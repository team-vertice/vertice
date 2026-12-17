// ICE URL classifiers shared by the browser client and the server-side
// reduction. Both sides must classify turn:/stun: URLs the same way.
export const TURN = /^turns?:/i;
export const STUN = /^stuns?:/i;
