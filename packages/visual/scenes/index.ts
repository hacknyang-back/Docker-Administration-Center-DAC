import type { Scene } from '../types.ts';
import { architecture, install, pull, lifecycle, vmVsContainer, namespaces } from './core.ts';
import { layers, buildCache, multiStage, portPublishing, bridgeDns, volumes, composeUp, registryFlow, firewall } from './more.ts';
import * as course from './course.ts';

export const SCENES: Record<string, Scene> = Object.fromEntries(
  [architecture, install, pull, lifecycle, vmVsContainer, namespaces, layers, buildCache, multiStage, portPublishing, bridgeDns, volumes, composeUp, registryFlow, firewall, ...Object.values(course)].map((s) => [s.id, s]),
);
