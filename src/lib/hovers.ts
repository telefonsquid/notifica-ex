import { MediaQuery } from 'svelte/reactivity';

// A mouse is around | touch screens skip building what only shows on hover, the server can't know and builds it
export const hovers = new MediaQuery('(hover: hover)', true)
