import space from './space.js';
import structures from './structures.js';
import diagrams from './diagrams.js';

export const SCENES = [...space, ...structures]; // in three dimensions
export const DIAGRAMS = diagrams;                // flat
export const ALL = [...SCENES, ...DIAGRAMS];
export const GROUPS = [{ name: 'Space', scenes: space }, { name: 'Structures', scenes: structures }, { name: 'Diagrams', scenes: diagrams }];
