/** Where the app is, and how screens send the student to each other. */
import type { Topic } from '../../engine/malrules';

export type Route =
  | { tab: 'xray' }
  /** Detective: start straight away on given suspects or a topic, or show the topic picker. */
  | { tab: 'detective'; suspects?: string[]; topic?: Topic; startedAt?: number }
  | { tab: 'map' };

export type Navigate = (route: Route) => void;
