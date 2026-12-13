import sodiumModule from 'libsodium-wrappers-sumo';

let readyPromise = null;

export function sodiumReady() {
  if (!readyPromise) {
    readyPromise = sodiumModule.ready.then(() => sodiumModule);
  }
  return readyPromise;
}

export function sodium() {
  return sodiumModule;
}
