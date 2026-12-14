import {
  LAST_PERFORMANCE_VERSION, applySessionToLastPerformance, buildLastPerformance, emptyLastPerformance,
  type LastPerformanceDoc,
} from "../last-performance-doc";
import { workoutDocId } from "../workout-variants";
import { detectPRs, type PRRecordStore } from "../pr-rules";
import {
  applySessionToTrainingDays, isCurrentTrainingDays, removeSessionFromTrainingDays, type TrainingDaysDoc,
} from "../training-days";
import type {
  BodyMeasurementDoc, BodyMeasurementInput, CompletedSet, ExerciseDefinition, GymMachine, PersonalRecordDoc, PRResult, Program,
  ProgramExerciseWeight, UserEquipmentConfig, UserSettings, Workout, WorkoutSessionDoc,
} from "../types";
import { FirestoreRest, and, autoId, where, type DocSnap, type Write } from "./firestore-rest";

// The MCP server's view of one user's data: the same documents and rules as lib/firestore.ts,
// read and written over Firestore REST as that user. Kept behaviour-for-behaviour with the app
// where it writes the same things (session + last-performance summary together, deleting a
// session undoes its weight changes, renaming a program cascades its display name).

const BATCH = 400;

type SessionData = Omit<WorkoutSessionDoc, "id">;

export class WorkoutStore {
  constructor(private readonly fs: FirestoreRest, readonly uid: string) {}

  private path(...segments: string[]): string {
    return ["users", this.uid, ...segments].join("/");
  }

  private async commitChunked(writes: Write[]): Promise<void> {
    for (let i = 0; i < writes.length; i += BATCH) await this.fs.commit(writes.slice(i, i + BATCH));
  }

  // The write that keeps the training-days summary in step with a session change, to commit
  // together with it. None when the summary is missing or an old version: the app rebuilds it
  // from the full history then (see training-days.ts).
  private async trainingDaysWrite(change: (doc: TrainingDaysDoc) => TrainingDaysDoc): Promise<Write[]> {
    const snap = await this.fs.get<TrainingDaysDoc>(this.path("settings", "trainingDays"));
    if (!snap || !isCurrentTrainingDays(snap.data)) return [];
    return [this.fs.setWrite(snap.path, { ...change(snap.data) }, { updateTime: snap.updateTime })];
  }

  // ── Settings & equipment ──

  async getSettings(): Promise<UserSettings> {
    const snap = await this.fs.get<Partial<UserSettings>>(this.path("settings", "prefs"));
    return { defaultRestSeconds: 120, soundEnabled: true, currentWeeks: {}, ...(snap?.data ?? {}) };
  }

  async setCurrentWeek(programId: string, week: number): Promise<void> {
    await this.fs.commit([this.fs.updateWrite(this.path("settings", "prefs"), { [`currentWeeks.${programId}`]: week }, false)]);
  }

  async getEquipment(): Promise<UserEquipmentConfig | null> {
    return (await this.fs.get<UserEquipmentConfig>(this.path("settings", "equipment")))?.data ?? null;
  }

  // ── Programs ──

  async listPrograms(): Promise<Program[]> {
    return (await this.fs.list<Omit<Program, "id">>(this.path("programs"))).map((d) => ({ ...d.data, id: d.id }));
  }

  async getProgram(programId: string): Promise<Program | null> {
    const snap = await this.fs.get<Omit<Program, "id">>(this.path("programs", programId));
    return snap ? { ...snap.data, id: snap.id } : null;
  }

  async requireProgram(programId: string): Promise<Program> {
    const program = await this.getProgram(programId);
    if (!program) throw new Error(`No program with id "${programId}". Use list_programs to see the ids.`);
    return program;
  }

  async renameProgram(programId: string, name: string): Promise<void> {
    await this.requireProgram(programId);
    const byProgram = where("programId", "EQUAL", programId);
    const [workouts, sessions] = await Promise.all([
      this.fs.query(this.path(), { from: [{ collectionId: "workouts" }], where: byProgram }),
      this.fs.query(this.path(), { from: [{ collectionId: "sessions" }], where: byProgram }),
    ]);
    await this.commitChunked([
      this.fs.updateWrite(this.path("programs", programId), { name }),
      ...[...workouts, ...sessions].map((d) => this.fs.updateWrite(d.path, { programName: name })),
    ]);
  }

  async setProgramArchived(programId: string, archived: boolean): Promise<void> {
    await this.requireProgram(programId);
    await this.fs.commit([this.fs.updateWrite(this.path("programs", programId), { archived })]);
  }

  // Sets an exercise's working weight in one program, keeping its hard streak and progressed band.
  async setProgramExerciseWeight(programId: string, definitionId: string, currentWeight: number): Promise<ProgramExerciseWeight> {
    const program = await this.requireProgram(programId);
    const existing = program.weights?.[definitionId];
    const next: ProgramExerciseWeight = { ...existing, currentWeight, hardStreak: existing?.hardStreak ?? 0 };
    await this.fs.commit([this.fs.updateWrite(this.path("programs", programId), { [`weights.${definitionId}`]: next })]);
    return next;
  }

  // ── Planned workouts (program days) ──

  async listWorkouts(programId: string, week?: number): Promise<Workout[]> {
    const filters = [where("programId", "EQUAL", programId), ...(week !== undefined ? [where("week", "EQUAL", week)] : [])];
    const docs = await this.fs.query<Omit<Workout, "id">>(this.path(), { from: [{ collectionId: "workouts" }], where: and(...filters) });
    return docs.map((d) => ({ ...d.data, id: d.id }));
  }

  async getWorkout(programId: string, week: number, dayOfWeek: string, variant?: string): Promise<Workout | null> {
    const snap = await this.fs.get<Omit<Workout, "id">>(this.path("workouts", workoutDocId(programId, week, dayOfWeek, variant)));
    return snap ? { ...snap.data, id: snap.id } : null;
  }

  async saveWorkout(workout: Workout): Promise<void> {
    const { id: _id, ...data } = workout;
    await this.fs.commit([
      this.fs.setWrite(this.path("workouts", workoutDocId(workout.programId, workout.week, workout.dayOfWeek, workout.variant)), data),
    ]);
  }

  // ── Exercise library ──

  async listDefinitions(): Promise<ExerciseDefinition[]> {
    return (await this.fs.list<Omit<ExerciseDefinition, "id">>(this.path("exerciseDefinitions"))).map((d) => ({ ...d.data, id: d.id }));
  }

  async createDefinition(definition: Omit<ExerciseDefinition, "id" | "createdAt" | "updatedAt">): Promise<ExerciseDefinition> {
    const id = autoId();
    const now = new Date();
    const data = { ...definition, createdAt: now, updatedAt: now };
    await this.fs.commit([this.fs.setWrite(this.path("exerciseDefinitions", id), data, { exists: false })]);
    return { ...data, id };
  }

  async updateDefinition(definitionId: string, updates: Partial<Omit<ExerciseDefinition, "id" | "createdAt" | "updatedAt">>): Promise<void> {
    const flat: Record<string, unknown> = { updatedAt: new Date() };
    for (const [k, v] of Object.entries(updates)) if (v !== undefined) flat[k] = v;
    await this.fs.commit([this.fs.updateWrite(this.path("exerciseDefinitions", definitionId), flat)]);
  }

  // ── Gym machines ──

  async listMachines(): Promise<GymMachine[]> {
    return (await this.fs.list<Omit<GymMachine, "id">>(this.path("gymMachines")))
      .map((d) => ({ ...d.data, id: d.id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async createMachine(machine: Pick<GymMachine, "name" | "plates">): Promise<GymMachine> {
    const id = autoId();
    const now = new Date();
    const data = { name: machine.name, plates: machine.plates, createdAt: now, updatedAt: now };
    await this.fs.commit([this.fs.setWrite(this.path("gymMachines", id), data, { exists: false })]);
    return { ...data, id };
  }

  // Updates the machine and, in the same commit, the weight copy on each exercise linked to it
  // (the app reads the machine's weights through applyGymMachines; the copy keeps them in step).
  async updateMachine(machineId: string, updates: Pick<GymMachine, "name" | "plates">, linkedDefinitionIds: string[]): Promise<void> {
    const now = new Date();
    await this.fs.commit([
      this.fs.updateWrite(this.path("gymMachines", machineId), { name: updates.name, plates: updates.plates, updatedAt: now }),
      ...linkedDefinitionIds.map((id) => this.fs.updateWrite(this.path("exerciseDefinitions", id), { weightOptions: updates.plates, updatedAt: now })),
    ]);
  }

  // ── Sessions ──

  private sessionFrom(d: DocSnap<SessionData>): WorkoutSessionDoc {
    return { ...d.data, id: d.id };
  }

  async listSessions(opts: { limit: number; since?: Date; until?: Date }): Promise<WorkoutSessionDoc[]> {
    const filters = [
      ...(opts.since ? [where("date", "GREATER_THAN_OR_EQUAL", opts.since)] : []),
      ...(opts.until ? [where("date", "LESS_THAN", opts.until)] : []),
    ];
    const docs = await this.fs.query<SessionData>(this.path(), {
      from: [{ collectionId: "sessions" }],
      ...(filters.length ? { where: and(...filters) } : {}),
      orderBy: [{ field: { fieldPath: "date" }, direction: "DESCENDING" }],
      limit: opts.limit,
    });
    return docs.map((d) => this.sessionFrom(d));
  }

  async getSession(sessionId: string): Promise<WorkoutSessionDoc | null> {
    const snap = await this.fs.get<SessionData>(this.path("sessions", sessionId));
    return snap ? this.sessionFrom(snap) : null;
  }

  private async requireSessionSnap(sessionId: string): Promise<DocSnap<SessionData>> {
    const snap = await this.fs.get<SessionData>(this.path("sessions", sessionId));
    if (!snap) throw new Error(`No session with id "${sessionId}". Use list_sessions to see the ids.`);
    return snap;
  }

  private async allSessions(): Promise<WorkoutSessionDoc[]> {
    const docs = await this.fs.query<SessionData>(this.path(), {
      from: [{ collectionId: "sessions" }],
      orderBy: [{ field: { fieldPath: "date" }, direction: "DESCENDING" }],
    });
    return docs.map((d) => this.sessionFrom(d));
  }

  async rebuildLastPerformance(excludeSessionId?: string): Promise<void> {
    const sessions = (await this.allSessions()).filter((s) => s.id !== excludeSessionId);
    await this.fs.commit([this.fs.setWrite(this.path("settings", "lastPerformance"), { ...buildLastPerformance(sessions) })]);
  }

  // Same rule as the app: an account with sessions but no usable summary must be rebuilt first,
  // rather than quietly answering "last time" from partial data.
  private async loadSummary(): Promise<{ doc: LastPerformanceDoc; updateTime: string | null }> {
    const snap = await this.fs.get<LastPerformanceDoc>(this.path("settings", "lastPerformance"));
    if (snap) {
      if (snap.data.version !== LAST_PERFORMANCE_VERSION) {
        throw new Error("The last-performance summary is an unsupported version. Open the web app to repair it before logging.");
      }
      return { doc: snap.data, updateTime: snap.updateTime };
    }
    const any = await this.fs.query(this.path(), { from: [{ collectionId: "sessions" }], limit: 1 });
    if (any.length > 0) {
      throw new Error("The last-performance summary is missing for this account. Open the web app to repair it before logging.");
    }
    return { doc: emptyLastPerformance(), updateTime: null };
  }

  // Writes a new session and folds it into the summary atomically. The summary write is guarded
  // by its last update time, so a concurrent save elsewhere makes this fail instead of losing data.
  async createSession(data: SessionData): Promise<string> {
    const id = autoId();
    const summary = await this.loadSummary();
    const next = applySessionToLastPerformance(summary.doc, { ...data, id });
    const days = await this.trainingDaysWrite((d) => applySessionToTrainingDays(d, { ...data, id }));
    await this.fs.commit([
      this.fs.setWrite(this.path("sessions", id), { ...data }, { exists: false }),
      this.fs.setWrite(this.path("settings", "lastPerformance"), { ...next }, summary.updateTime ? { updateTime: summary.updateTime } : { exists: false }),
      ...days,
    ]);
    return id;
  }

  // Replaces a session's sets (and optionally duration), guarded against a concurrent edit, then
  // rebuilds the summary. Like the app's edit, PRs and program weights are not recalculated.
  async replaceSessionSets(sessionId: string, update: (sets: CompletedSet[]) => CompletedSet[], durationSeconds?: number): Promise<CompletedSet[]> {
    const snap = await this.requireSessionSnap(sessionId);
    const sets = update(snap.data.sets ?? []);
    const write = this.fs.updateWrite(snap.path, { sets, ...(durationSeconds !== undefined ? { durationSeconds } : {}) });
    write.currentDocument = { updateTime: snap.updateTime };
    await this.fs.commit([write]);
    await this.rebuildLastPerformance();
    return sets;
  }

  private async undoProgression(programId: string | undefined, changes: NonNullable<WorkoutSessionDoc["progressionChanges"]>): Promise<void> {
    if (!programId || changes.length === 0) return;
    const program = await this.getProgram(programId);
    const writes: Write[] = [];
    for (const { definitionId, before, after } of changes) {
      const current = program?.weights?.[definitionId];
      if (current?.currentWeight !== after.currentWeight || current?.hardStreak !== after.hardStreak || current?.equipmentDetail !== after.equipmentDetail) continue;
      writes.push(this.fs.updateWrite(this.path("programs", programId), { [`weights.${definitionId}`]: before }));
    }
    await this.fs.commit(writes);
  }

  // Mirrors lib/firestore.ts deleteSessionExercise.
  async deleteSessionSets(sessionId: string, setIds: string[]): Promise<void> {
    const snap = await this.requireSessionSnap(sessionId);
    const session = snap.data;
    const ids = new Set(setIds);
    const all = session.sets ?? [];
    const sets = all.filter((s) => !ids.has(s.id));
    const working = (list: CompletedSet[]) => new Set(list.filter((s) => s.phase !== "warmup").map((s) => s.definitionId));
    const removed = working(all.filter((s) => ids.has(s.id)));
    const kept = working(sets);
    const changes = session.progressionChanges ?? [];
    const undone = changes.filter((c) => removed.has(c.definitionId) && !kept.has(c.definitionId));
    await this.undoProgression(session.programId, undone);
    await this.fs.commit([this.fs.updateWrite(snap.path, { sets, progressionChanges: changes.filter((c) => !undone.includes(c)) })]);
    await this.rebuildLastPerformance();
  }

  // Mirrors lib/firestore.ts deleteSession: undo its weight changes, fix the summary, then delete.
  async deleteSession(sessionId: string): Promise<void> {
    const snap = await this.requireSessionSnap(sessionId);
    await this.undoProgression(snap.data.programId, snap.data.progressionChanges ?? []);
    const summary = await this.fs.get<LastPerformanceDoc>(this.path("settings", "lastPerformance"));
    if (summary?.data.version === LAST_PERFORMANCE_VERSION && Object.values(summary.data.entries).some((e) => e.sessionId === sessionId)) {
      await this.rebuildLastPerformance(sessionId);
    }
    await this.fs.commit([
      this.fs.deleteWrite(snap.path),
      ...(await this.trainingDaysWrite((d) => removeSessionFromTrainingDays(d, sessionId))),
    ]);
  }

  async saveSkippedDay(s: { programId: string; programName: string; week: number; dayOfWeek: string; date: Date }): Promise<string> {
    const id = autoId();
    const data = { ...s, completed: false, skipped: true, durationSeconds: 0, sets: [] };
    await this.fs.commit([
      this.fs.setWrite(this.path("sessions", id), data, { exists: false }),
      ...(await this.trainingDaysWrite((d) => applySessionToTrainingDays(d, { ...data, id }))),
    ]);
    return id;
  }

  // ── Personal records ──

  prStore(): PRRecordStore {
    return {
      getPR: async (name, type) => (await this.fs.get<PersonalRecordDoc>(this.path("personalRecords", `${name}_${type}`)))?.data.value ?? null,
      savePR: async (name, type, value) => {
        await this.fs.commit([this.fs.setWrite(this.path("personalRecords", `${name}_${type}`), {
          exerciseName: name, recordType: type, value, date: new Date(),
        })]);
      },
    };
  }

  async recordPRs(sets: CompletedSet[]): Promise<PRResult[]> {
    const byExercise = new Map<string, CompletedSet[]>();
    for (const s of sets) byExercise.set(s.exerciseName, [...(byExercise.get(s.exerciseName) ?? []), s]);
    const out: PRResult[] = [];
    for (const [name, list] of byExercise) out.push(...(await detectPRs(this.prStore(), name, list)));
    return out;
  }

  async listPRs(): Promise<PersonalRecordDoc[]> {
    return (await this.fs.list<PersonalRecordDoc>(this.path("personalRecords"))).map((d) => d.data);
  }

  // ── Body measurements ──

  async listMeasurements(since?: Date): Promise<BodyMeasurementDoc[]> {
    const docs = await this.fs.query<Omit<BodyMeasurementDoc, "id">>(this.path(), {
      from: [{ collectionId: "bodyMeasurements" }],
      ...(since ? { where: where("date", "GREATER_THAN_OR_EQUAL", since) } : {}),
      orderBy: [{ field: { fieldPath: "date" }, direction: "ASCENDING" }],
    });
    return docs.map((d) => ({ ...d.data, id: d.id }));
  }

  async addMeasurement(input: BodyMeasurementInput): Promise<string> {
    const id = autoId();
    await this.fs.commit([this.fs.setWrite(this.path("bodyMeasurements", id), { ...input }, { exists: false })]);
    return id;
  }
}
