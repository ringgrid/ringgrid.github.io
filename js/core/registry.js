// Game registry. To add a board: write js/games/<id>.js (default export { mount(el, ctx) }),
// add a mode entry in data/manifest.json (with its dataKey), and add one line here.
export const GAME_MODULES = {
  keepcut: () => import('../games/keepcut.js'),
  auction: () => import('../games/auction.js'),
  top5: () => import('../games/top5.js'),
  twocolumn: () => import('../games/twocolumn.js'),
  draftgrid: () => import('../games/draftgrid.js'),
  scoretarget: () => import('../games/scoretarget.js'),
  tieredquiz: () => import('../games/tieredquiz.js'),
  higherlower: () => import('../games/higherlower.js'),
  ladder: () => import('../games/ladder.js'),
  banker: () => import('../games/banker.js'),
  golf: () => import('../games/golf.js'),
  theme: () => import('../games/theme.js'),
  splitface: () => import('../games/splitface.js'),
  pathbelt: () => import('../games/pathbelt.js'),
  tagrope: () => import('../games/tagrope.js'),
  rumblesweep: () => import('../games/rumblesweep.js'),
  beatclock: () => import('../games/beatclock.js'),
  heatmeter: () => import('../games/heatmeter.js'),
  contract: () => import('../games/contract.js'),
};

export async function loadGame(id) {
  const loader = GAME_MODULES[id] || (() => import('../games/stub.js'));
  return (await loader()).default;
}
