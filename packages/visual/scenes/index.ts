import type { Scene } from '../types.ts';
import { architecture, install, pull, lifecycle, vmVsContainer, namespaces } from './core.ts';
import { layers, buildCache, multiStage, portPublishing, bridgeDns, volumes, composeUp, registryFlow, firewall } from './more.ts';
import { courseIsolation, courseNetwork } from './course.ts';

export const SCENES: Record<string, Scene> = Object.fromEntries(
  [architecture, install, pull, lifecycle, vmVsContainer, namespaces, layers, buildCache, multiStage, portPublishing, bridgeDns, volumes, composeUp, registryFlow, firewall, courseIsolation, courseNetwork].map((s) => [s.id, s]),
);
