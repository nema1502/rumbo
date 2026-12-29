import type { EventIsland } from "../components/world/cover/event-island.ts";

export interface ProfileInput {
  name: string;
  bio: string;
  community: string;
  passIds: string[];
  eventIds: string[];
}

export interface ProfileEditor extends ProfileInput {
  enabled: boolean;
  activation: string;
  href: string | null;
  /** Cómo se llama en Mi cuenta. De ahí sale su personaje mientras no arme ninguno, y no del nombre que publica. */
  holder: string;
  /** El personaje que armó. */
  character?: string;
  passes: { id: string; name: string; island?: EventIsland }[];
  events: { id: string; name: string }[];
}

export interface ProfileBadge {
  name: string;
  island?: EventIsland;
  badgeHref?: string;
  proofHref?: string;
}

export interface OrganizedEvent {
  name: string;
  href: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  entered: number;
  island?: EventIsland;
}

export interface PublicProfile {
  name: string;
  bio: string;
  community: string;
  character?: string;
  badges: ProfileBadge[];
  events: OrganizedEvent[];
}
