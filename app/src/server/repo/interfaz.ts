// Repo: todo lo que se les puede pedir a los datos, ordenado por tema, con lo que promete cada pedido. Quien la cumple es
// SqlRepo (sql.ts), y la da getRepo (../repo.ts).
import type {
  Benefit,
  BenefitPatch,
  CheckIn,
  DevAccount,
  EventAction,
  EventActionKind,
  EventPatch,
  EventRecord,
  EventStats,
  GrantSource,
  ImportRun,
  IssueReservation,
  NewBenefit,
  NewCheckIn,
  NewEvent,
  NewEventAction,
  NewPass,
  NewRedemption,
  NewTicketType,
  Organizer,
  OrganizerSession,
  Pass,
  PassBenefit,
  PassPatch,
  PassView,
  Person,
  PollarNotice,
  RecordedRedemption,
  Redemption,
  RedemptionAdmission,
  SampleProof,
  SyncMark,
  Team,
  TicketType,
  TicketTypeBenefit,
  TicketTypePatch,
  WalletAuthRequest,
  WalletChallenge,
  WalletLink,
  WalletProvider,
} from "./tipos.ts";

export interface Repo {
  // Eventos
  listEvents(): Promise<EventRecord[]>;
  getEventBySlug(slug: string): Promise<EventRecord | null>;
  getEventById(id: string): Promise<EventRecord | null>;
  createEvent(input: NewEvent): Promise<EventRecord>;
  /** Lo mismo, pero si ese slug ya lo tiene otro evento devuelve null en vez de fallar (crear desde una plantilla prueba otro). */
  createEventIfSlugFree(input: NewEvent): Promise<EventRecord | null>;
  resumeSample(id: string, proof: SampleProof): Promise<boolean>;
  supportsListOnly(): Promise<boolean>;
  updateEvent(id: string, patch: EventPatch): Promise<EventRecord>;

  // Tipos de entrada
  listTicketTypes(eventId: string): Promise<TicketType[]>;
  getTicketType(id: string): Promise<TicketType | null>;
  createTicketType(input: NewTicketType): Promise<TicketType>;
  updateTicketType(id: string, patch: TicketTypePatch): Promise<TicketType>;
  /** Le pone el contrato a una entrada que todavía no tiene. Devuelve false si otro ya se lo puso: ese no se pisa. */
  setTicketTypeContractIfEmpty(id: string, contractId: string): Promise<boolean>;
  /** Anota cómo salió el aviso a Pollar, solo si la entrada sigue con ese contrato. */
  setTicketTypePollarNotice(id: string, contractId: string, notice: PollarNotice): Promise<void>;
  /** Borra un tipo de entrada sin credenciales (el borrador de un evento). Con credenciales falla. */
  deleteTicketType(id: string): Promise<void>;

  // Beneficios: el catálogo del evento y qué trae cada entrada
  listBenefits(eventId: string): Promise<Benefit[]>;
  getBenefit(id: string): Promise<Benefit | null>;
  createBenefit(input: NewBenefit): Promise<Benefit>;
  updateBenefit(id: string, patch: BenefitPatch): Promise<Benefit>;
  /** Borra un beneficio sin canjes (el borrador de un evento), con lo que de él cuelga. */
  deleteBenefit(id: string): Promise<void>;
  /** Dice que la entrada trae ese beneficio, y con qué número se canjea en su contrato. */
  linkBenefit(ticketTypeId: string, benefitId: string, chainIndex: number): Promise<void>;
  listTicketTypeBenefits(ticketTypeId: string): Promise<TicketTypeBenefit[]>;
  /** Quita todos los beneficios de una entrada (para volver a numerarlos al editar el borrador). */
  clearTicketTypeBenefits(ticketTypeId: string): Promise<void>;

  // Personas
  getPersonById(id: string): Promise<Person | null>;
  getPersonByEmail(email: string): Promise<Person | null>;
  /** Las personas de esos correos (equivalentes según emailKey), de a tandas: una consulta por cada quinientos. */
  listPersonsByEmails(emails: readonly string[]): Promise<Person[]>;
  /**
   * Crea la persona, o devuelve la que ya tiene ese correo. A quien ya existe no se le cambia el nombre: si no,
   * cualquiera que escriba el correo de otra persona la renombraría en todos sus eventos.
   */
  upsertPerson(input: { name: string; email: string }): Promise<Person>;
  /** Pisa el nombre guardado. Solo con el correo confirmado: upsertPerson no lo cambia, porque el correo lo escribe cualquiera. */
  setPersonName(id: string, name: string): Promise<void>;

  // Pases
  createPass(input: NewPass): Promise<Pass>;
  getPass(id: string): Promise<Pass | null>;
  getPassView(id: string): Promise<PassView | null>;
  findPass(eventId: string, personId: string): Promise<Pass | null>;
  findPassByAccount(eventId: string, account: string): Promise<Pass | null>;
  /** Los pases de esa persona, y los que están a nombre de esa cuenta, en todos los eventos. */
  listPassesOf(owner: { personId: string | null; account: string }): Promise<Pass[]>;
  listPasses(eventId: string): Promise<Pass[]>;
  listRevokedPassIds(eventId: string): Promise<string[]>;
  /** null: la base todavía no tiene la migración 026. */
  revokePass(eventId: string, passId: string): Promise<boolean | null>;
  /** Los pases del evento con su persona, en una sola consulta (el escáner, la puerta, el panel y los CSV). */
  listPassesWithPerson(eventId: string): Promise<Array<{ pass: Pass; person: Person }>>;
  /** Si no quedan lugares. Con "issued" cuenta solo los que ya son de alguien, y no los que una inscripción tiene reservados. */
  eventFull(event: Pick<EventRecord, "id" | "capacity">, counting?: "issued"): Promise<boolean>;
  reserveIssue(pass: Pass, contract: string, account: string): Promise<IssueReservation | "sold_out" | "changed">;
  /** Las reservas del evento que siguen tomadas, cada una con su pase. */
  listReservations(eventId: string): Promise<Array<{ pass: Pass; reservation: IssueReservation }>>;
  /**
   * La reserva pasa a otro intento, o anota lo que está por mandar. Es la misma, sin soltar el lugar, y devuelve su ficha
   * nueva. Lanza si `id` ya no es la suya: otro intento siguió con ella.
   */
  renewIssue(passId: string, id: string, contract: string, account: string, txHash?: string): Promise<string>;
  /** Termina la reserva: activa la credencial y le da los canjes de su entrada, o (con null) suelta el lugar. */
  settleIssue(passId: string, id: string, activation: PassPatch | null): Promise<Pass>;
  updatePass(id: string, patch: PassPatch): Promise<Pass>;

  // Beneficios de cada pase
  listPassBenefits(passId: string): Promise<PassBenefit[]>;
  /** Los beneficios de todos los pases del evento, por id de pase, en una sola consulta. */
  listPassBenefitsByEvent(eventId: string): Promise<Map<string, PassBenefit[]>>;
  grantBenefit(passId: string, benefitId: string, source: GrantSource): Promise<void>;
  /** Otorga lo que trae la entrada del pase. */
  grantTicketBenefits(passId: string): Promise<PassBenefit[]>;

  // Check-ins (espejo de la cadena)
  /** Registra la entrada, o devuelve la que ya tenía ese clientId. Si el clientId es de otro pase u otro evento, lanza ClientIdTaken. */
  recordCheckIn(input: NewCheckIn, source?: "scan" | "chain"): Promise<CheckIn>;
  listCheckIns(eventId: string): Promise<CheckIn[]>;
  listCheckInsForPass(passId: string): Promise<CheckIn[]>;
  markCheckIn(id: string, mark: SyncMark): Promise<CheckIn>;

  // Canjes (espejo de la cadena)
  /** Registra el canje, o devuelve el que ya tenía ese clientId. Si el clientId es de otro pase, evento o beneficio, lanza ClientIdTaken. */
  recordRedemption(input: NewRedemption, source?: "scan" | "chain"): Promise<RecordedRedemption>;
  /**
   * Reserva un canje pendiente de forma atómica: mismo pase/beneficio no doble, o sin stock, no insertan.
   * Pase y beneficio deben ser del evento (invalid si no). Cuenta personas, como countRedeemed; null no tiene tope.
   * Reintentar el mismo clientId devuelve su fila, incluso doble o sincronizada; uno ajeno lanza ClientIdTaken.
   * No autoriza el puesto, el QR ni el derecho al beneficio: eso le toca a quien llama. No cambia la puerta.
   * El espejo offline sigue usando recordRedemption: una entrega ya hecha no se rechaza por el tope.
   */
  admitRedemption(input: NewRedemption): Promise<RedemptionAdmission>;
  listRedemptions(eventId: string): Promise<Redemption[]>;
  listRedemptionsForPass(passId: string): Promise<Redemption[]>;
  markRedemption(id: string, mark: SyncMark): Promise<Redemption>;
  /** Cuántas personas canjearon ese beneficio según el espejo (sin contar los dobles): para el tope de stock. */
  countRedeemed(benefitId: string): Promise<number>;

  // Cuentas de desarrollo (solo red de prueba)
  getDevAccount(personId: string): Promise<DevAccount | null>;
  devAccountOwner(publicKey: string): Promise<string | null>;
  saveDevAccount(input: Omit<DevAccount, "createdAt">): Promise<DevAccount>;
  markDevAccountFunded(personId: string): Promise<void>;

  // Cuentas propias (Pollar): la cuenta ligada a cada persona, los desafíos y las autorizaciones por firmar
  getWalletLink(personId: string): Promise<WalletLink | null>;
  getWalletLinkByAccount(publicKey: string): Promise<WalletLink | null>;
  /** Solo una identidad borrada puede ceder su vínculo sin confirmar el correo. */
  isErasedPerson(personId: string): Promise<boolean>;
  reclaimErasedWallet(link: WalletLink, personId: string): Promise<boolean>;
  /** Liga la cuenta a la persona. Si la persona ya tenía una o la cuenta ya era de otra, no cambia nada y devuelve false. */
  linkWallet(input: { personId: string; provider: WalletProvider; publicKey: string }): Promise<boolean>;
  /**
   * Liga la cuenta a la persona y suelta lo que cada una tenía ligado de antes. Solo con el correo confirmado: una liga
   * vieja pudo nacer de un correo escrito a mano. False si otro pedido se adelantó.
   */
  moveWalletLink(input: { personId: string; provider: WalletProvider; publicKey: string }): Promise<boolean>;
  createWalletChallenge(input: { id: string; publicKey: string; message: string; expiresAt: string }): Promise<WalletChallenge>;
  /** Lo marca usado y lo devuelve, solo si es de esa cuenta, no se usó y no venció. Si no, null. */
  useWalletChallenge(id: string, publicKey: string, at?: string): Promise<WalletChallenge | null>;
  createWalletAuthRequest(input: Omit<WalletAuthRequest, "createdAt" | "usedAt">): Promise<WalletAuthRequest>;
  /** Lo marca usado y lo devuelve, solo si no se usó y no venció. Si no, null. */
  useWalletAuthRequest(id: string, at?: string): Promise<WalletAuthRequest | null>;

  // Cuentas de organizador y sus sesiones (src/server/organizador.ts)
  getOrganizerById(id: string): Promise<Organizer | null>;
  getOrganizerByAccount(publicKey: string): Promise<Organizer | null>;
  /** Crea la cuenta de organizador, o actualiza la que ya tiene esa cuenta de Stellar: la última entrada y el nombre, si vino uno. */
  upsertOrganizer(input: { publicKey: string; provider: WalletProvider; name?: string }): Promise<Organizer>;
  createOrganizerSession(input: { id: string; organizerId: string; expiresAt: string }): Promise<OrganizerSession>;
  getOrganizerSession(id: string): Promise<OrganizerSession | null>;
  touchOrganizerSession(id: string, at: string): Promise<void>;
  deleteOrganizerSession(id: string): Promise<void>;
  /** Los eventos de esa cuenta, los más nuevos primero. */
  listEventsByOrganizer(organizerId: string): Promise<EventRecord[]>;
  /** Cuántos eventos creó esa cuenta desde `since` (ISO 8601): el tope de creación por día. */
  countEventsByOrganizerSince(organizerId: string, since: string): Promise<number>;
  /** Cuándo se creó cada evento con cuenta (de cualquier cuenta) desde `since`, de más viejo a más nuevo: el techo de todo Rumbo. */
  listAccountEventTimesSince(since: string): Promise<string[]>;

  // Equipos (la inscripción de la hackatón)
  /** Crea el equipo, o devuelve el que ya tenía ese nombre en el evento (sin importar mayúsculas). */
  createTeam(eventId: string, name: string): Promise<{ team: Team; created: boolean }>;
  getTeam(id: string): Promise<Team | null>;
  listTeams(eventId: string): Promise<Team[]>;
  /** Pone la credencial en el equipo. Si ya estaba en otro, lo cambia. */
  setPassTeam(passId: string, teamId: string): Promise<void>;
  getPassTeam(passId: string): Promise<Team | null>;
  listTeamPasses(teamId: string): Promise<Pass[]>;
  /** El equipo de cada credencial del evento que tiene uno. */
  listPassTeams(eventId: string): Promise<Array<{ passId: string; team: Team }>>;
  /** Saca la credencial de su equipo, si estaba en uno. */
  removePassTeam(passId: string): Promise<void>;
  /** Borra el equipo (sus integrantes quedan sin equipo). */
  deleteTeam(teamId: string): Promise<void>;
  /** Cambia el nombre del equipo. Si otro equipo del evento ya se llama así, la base lo rechaza. */
  renameTeam(teamId: string, name: string): Promise<Team | null>;

  // Importaciones de lista
  withImportLock<T>(eventId: string, prepare: (repo: Repo) => Promise<T>): Promise<T>;
  listImportDuplicates(eventId: string, emails: readonly string[]): Promise<Set<string>>;
  createImportRun(input: { eventId: string; source: string; summary: Record<string, unknown> }): Promise<ImportRun>;
  getImportRun(id: string): Promise<ImportRun | null>;
  updateImportRun(id: string, summary: Record<string, unknown>): Promise<ImportRun>;
  listPassesByImportRun(runId: string): Promise<Pass[]>;

  // Lo que se hizo en cada evento
  recordEventAction(input: NewEventAction): Promise<void>;
  /** Las últimas acciones del evento, de la más nueva a la más vieja. */
  listEventActions(eventId: string, limit?: number): Promise<EventAction[]>;
  /** Si eso ya quedó anotado en el evento. */
  hasEventAction(eventId: string, action: EventActionKind): Promise<boolean>;

  // El informe
  getEventStats(eventId: string): Promise<EventStats>;
}
