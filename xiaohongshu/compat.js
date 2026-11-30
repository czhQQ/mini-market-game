// Only backfill APIs actually used by the game on the Chrome 61 baseline.
(function () {
  function install(target, name, implementation) {
    if (!(name in target)) {
      Object.defineProperty(target, name, {
        value: implementation,
        configurable: true,
        writable: true,
      });
    }
  }

  install(window, 'globalThis', window);
  function detectFlexGap() {
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:absolute;visibility:hidden;display:flex;flex-direction:column;row-gap:1px';
    probe.appendChild(document.createElement('div'));
    probe.appendChild(document.createElement('div'));
    document.body.appendChild(probe);
    if (probe.scrollHeight !== 1) document.documentElement.classList.add('market-xhs-legacy-gap');
    probe.remove();
  }
  if (document.body) detectFlexGap();
  else document.addEventListener('DOMContentLoaded', detectFlexGap, { once: true });
  install(Element.prototype, 'replaceChildren', function () {
    while (this.firstChild) this.removeChild(this.firstChild);
    this.append.apply(this, arguments);
  });
  if (!window.AbortController) {
    install(window, 'AbortController', function () {
      const signal = document.createDocumentFragment();
      signal.aborted = false;
      this.signal = signal;
      this.abort = function () {
        if (signal.aborted) return;
        signal.aborted = true;
        signal.dispatchEvent(new Event('abort'));
      };
    });
  }
  // Early WebViews accept listener options but ignore the signal property.
  const add = EventTarget.prototype.addEventListener;
  const remove = EventTarget.prototype.removeEventListener;
  let signalSupported = false;
  const noop = function () {};
  const probe = document.createDocumentFragment();
  probe.addEventListener('probe', noop, {
    get signal() {
      signalSupported = true;
      return undefined;
    },
  });
  probe.removeEventListener('probe', noop);
  if (!signalSupported) {
    EventTarget.prototype.addEventListener = function (name, callback, options) {
      if (options && options.signal) {
        if (options.signal.aborted) return;
        add.call(
          options.signal,
          'abort',
          () => remove.call(this, name, callback, !!options.capture),
          { once: true },
        );
      }
      return add.call(this, name, callback, options);
    };
  }
  install(Object, 'fromEntries', function (entries) {
    const result = {};
    for (const pair of entries) {
      Object.defineProperty(result, pair[0], {
        value: pair[1],
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    return result;
  });
  install(Array.prototype, 'flatMap', function (callback, receiver) {
    const result = [];
    this.forEach(function (value, index, list) {
      const mapped = callback.call(receiver, value, index, list);
      if (Array.isArray(mapped))
        mapped.forEach(function (item) {
          result.push(item);
        });
      else result.push(mapped);
    });
    return result;
  });
  install(Array.prototype, 'at', function (index) {
    const offset = Math.trunc(Number(index) || 0);
    return this[offset < 0 ? this.length + offset : offset];
  });
  install(Promise.prototype, 'finally', function (callback) {
    if (typeof callback !== 'function') return this.then(callback, callback);
    return this.then(
      function (value) {
        return Promise.resolve(callback()).then(function () {
          return value;
        });
      },
      function (error) {
        return Promise.resolve(callback()).then(function () {
          throw error;
        });
      },
    );
  });
  // Game snapshots and control bindings consist entirely of plain objects and arrays.
  install(window, 'structuredClone', function cloneGameData(value) {
    if (value === null || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(cloneGameData);
    return Object.fromEntries(
      Object.entries(value).map(function (pair) {
        return [pair[0], cloneGameData(pair[1])];
      }),
    );
  });
})();
