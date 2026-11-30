import { Loader } from 'three/src/loaders/Loader.js';

// Three's object/geometry parsers also expose URL-loading methods. The mini tool
// supplies scenes in memory, so omit the secondary network and image loaders.
class OfflineLoader extends Loader {
  setResponseType() {
    return this;
  }
  setMimeType() {
    return this;
  }
  load() {
    throw new Error('Only packaged market models can be loaded.');
  }
}

export { OfflineLoader as FileLoader, OfflineLoader as ImageLoader };
