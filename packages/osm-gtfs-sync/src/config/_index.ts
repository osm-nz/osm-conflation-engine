import type { NetworkConfig } from '../types/config.def.js';
import { AU } from './AU.js';
import { CA } from './CA.js';
import { CH } from './CH.js';
import { CZ } from './CZ.js';
import { DE } from './DE.js';
import { FR } from './FR.js';
import { IL } from './IL.js';
import { NZ } from './NZ.js';
import { US } from './US.js';

export const CONFIG: NetworkConfig[] = [
  //
  ...AU,
  ...CA,
  ...CH,
  ...CZ,
  ...DE,
  ...FR,
  ...IL,
  ...NZ,
  ...US,
];
