"use strict";
var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/constants.js
var require_constants = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/constants.js"(exports2, module2) {
    "use strict";
    var BINARY_TYPES = ["nodebuffer", "arraybuffer", "fragments"];
    var hasBlob = typeof Blob !== "undefined";
    if (hasBlob) BINARY_TYPES.push("blob");
    module2.exports = {
      BINARY_TYPES,
      CLOSE_TIMEOUT: 3e4,
      EMPTY_BUFFER: Buffer.alloc(0),
      GUID: "258EAFA5-E914-47DA-95CA-C5AB0DC85B11",
      hasBlob,
      kForOnEventAttribute: Symbol("kIsForOnEventAttribute"),
      kListener: Symbol("kListener"),
      kStatusCode: Symbol("status-code"),
      kWebSocket: Symbol("websocket"),
      NOOP: () => {
      }
    };
  }
});

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/buffer-util.js
var require_buffer_util = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/buffer-util.js"(exports2, module2) {
    "use strict";
    var { websocketMask, websocketUnmask } = require("http");
    var { EMPTY_BUFFER } = require_constants();
    var FastBuffer = Buffer[Symbol.species];
    function concat(list, totalLength) {
      if (list.length === 0) return EMPTY_BUFFER;
      if (list.length === 1) return list[0];
      const target = Buffer.allocUnsafe(totalLength);
      let offset = 0;
      for (let i = 0; i < list.length; i++) {
        const buf = list[i];
        target.set(buf, offset);
        offset += buf.length;
      }
      if (offset < totalLength) {
        return new FastBuffer(target.buffer, target.byteOffset, offset);
      }
      return target;
    }
    function _mask(source, mask, output, offset, length) {
      for (let i = 0; i < length; i++) {
        output[offset + i] = source[i] ^ mask[i & 3];
      }
    }
    function _unmask(buffer, mask) {
      for (let i = 0; i < buffer.length; i++) {
        buffer[i] ^= mask[i & 3];
      }
    }
    function toArrayBuffer(buf) {
      if (buf.length === buf.buffer.byteLength) {
        return buf.buffer;
      }
      return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
    }
    function toBuffer(data) {
      toBuffer.readOnly = true;
      if (Buffer.isBuffer(data)) return data;
      let buf;
      if (data instanceof ArrayBuffer) {
        buf = new FastBuffer(data);
      } else if (ArrayBuffer.isView(data)) {
        buf = new FastBuffer(data.buffer, data.byteOffset, data.byteLength);
      } else {
        buf = Buffer.from(data);
        toBuffer.readOnly = false;
      }
      return buf;
    }
    module2.exports = {
      concat,
      mask: _mask,
      toArrayBuffer,
      toBuffer,
      unmask: _unmask
    };
    if (websocketMask) {
      module2.exports.mask = function(source, mask, output, offset, length) {
        if (length < 24) _mask(source, mask, output, offset, length);
        else websocketMask(source, mask, output, offset, length);
      };
      module2.exports.unmask = function(buffer, mask) {
        if (buffer.length < 24) _unmask(buffer, mask);
        else websocketUnmask(buffer, mask);
      };
    } else if (!process.env.WS_NO_BUFFER_UTIL) {
      try {
        const bufferUtil = require("bufferutil");
        module2.exports.mask = function(source, mask, output, offset, length) {
          if (length < 48) _mask(source, mask, output, offset, length);
          else bufferUtil.mask(source, mask, output, offset, length);
        };
        module2.exports.unmask = function(buffer, mask) {
          if (buffer.length < 32) _unmask(buffer, mask);
          else bufferUtil.unmask(buffer, mask);
        };
      } catch (e) {
      }
    }
  }
});

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/limiter.js
var require_limiter = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/limiter.js"(exports2, module2) {
    "use strict";
    var kDone = Symbol("kDone");
    var kRun = Symbol("kRun");
    var Limiter = class {
      /**
       * Creates a new `Limiter`.
       *
       * @param {Number} [concurrency=Infinity] The maximum number of jobs allowed
       *     to run concurrently
       */
      constructor(concurrency) {
        this[kDone] = () => {
          this.pending--;
          this[kRun]();
        };
        this.concurrency = concurrency || Infinity;
        this.jobs = [];
        this.pending = 0;
      }
      /**
       * Adds a job to the queue.
       *
       * @param {Function} job The job to run
       * @public
       */
      add(job) {
        this.jobs.push(job);
        this[kRun]();
      }
      /**
       * Removes a job from the queue and runs it if possible.
       *
       * @private
       */
      [kRun]() {
        if (this.pending === this.concurrency) return;
        if (this.jobs.length) {
          const job = this.jobs.shift();
          this.pending++;
          job(this[kDone]);
        }
      }
    };
    module2.exports = Limiter;
  }
});

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/permessage-deflate.js
var require_permessage_deflate = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/permessage-deflate.js"(exports2, module2) {
    "use strict";
    var zlib = require("zlib");
    var bufferUtil = require_buffer_util();
    var Limiter = require_limiter();
    var { kStatusCode } = require_constants();
    var FastBuffer = Buffer[Symbol.species];
    var TRAILER = Buffer.from([0, 0, 255, 255]);
    var kPerMessageDeflate = Symbol("permessage-deflate");
    var kTotalLength = Symbol("total-length");
    var kCallback = Symbol("callback");
    var kBuffers = Symbol("buffers");
    var kError = Symbol("error");
    var zlibLimiter;
    var PerMessageDeflate = class {
      /**
       * Creates a PerMessageDeflate instance.
       *
       * @param {Object} [options] Configuration options
       * @param {(Boolean|Number)} [options.clientMaxWindowBits] Advertise support
       *     for, or request, a custom client window size
       * @param {Boolean} [options.clientNoContextTakeover=false] Advertise/
       *     acknowledge disabling of client context takeover
       * @param {Number} [options.concurrencyLimit=10] The number of concurrent
       *     calls to zlib
       * @param {Boolean} [options.isServer=false] Create the instance in either
       *     server or client mode
       * @param {Number} [options.maxPayload=0] The maximum allowed message length
       * @param {(Boolean|Number)} [options.serverMaxWindowBits] Request/confirm the
       *     use of a custom server window size
       * @param {Boolean} [options.serverNoContextTakeover=false] Request/accept
       *     disabling of server context takeover
       * @param {Number} [options.threshold=1024] Size (in bytes) below which
       *     messages should not be compressed if context takeover is disabled
       * @param {Object} [options.zlibDeflateOptions] Options to pass to zlib on
       *     deflate
       * @param {Object} [options.zlibInflateOptions] Options to pass to zlib on
       *     inflate
       */
      constructor(options) {
        this._options = options || {};
        this._threshold = this._options.threshold !== void 0 ? this._options.threshold : 1024;
        this._maxPayload = this._options.maxPayload | 0;
        this._isServer = !!this._options.isServer;
        this._deflate = null;
        this._inflate = null;
        this.params = null;
        if (!zlibLimiter) {
          const concurrency = this._options.concurrencyLimit !== void 0 ? this._options.concurrencyLimit : 10;
          zlibLimiter = new Limiter(concurrency);
        }
      }
      /**
       * @type {String}
       */
      static get extensionName() {
        return "permessage-deflate";
      }
      /**
       * Create an extension negotiation offer.
       *
       * @return {Object} Extension parameters
       * @public
       */
      offer() {
        const params = {};
        if (this._options.serverNoContextTakeover) {
          params.server_no_context_takeover = true;
        }
        if (this._options.clientNoContextTakeover) {
          params.client_no_context_takeover = true;
        }
        if (this._options.serverMaxWindowBits) {
          params.server_max_window_bits = this._options.serverMaxWindowBits;
        }
        if (this._options.clientMaxWindowBits) {
          params.client_max_window_bits = this._options.clientMaxWindowBits;
        } else if (this._options.clientMaxWindowBits == null) {
          params.client_max_window_bits = true;
        }
        return params;
      }
      /**
       * Accept an extension negotiation offer/response.
       *
       * @param {Array} configurations The extension negotiation offers/reponse
       * @return {Object} Accepted configuration
       * @public
       */
      accept(configurations) {
        configurations = this.normalizeParams(configurations);
        this.params = this._isServer ? this.acceptAsServer(configurations) : this.acceptAsClient(configurations);
        return this.params;
      }
      /**
       * Releases all resources used by the extension.
       *
       * @public
       */
      cleanup() {
        if (this._inflate) {
          this._inflate.close();
          this._inflate = null;
        }
        if (this._deflate) {
          const callback = this._deflate[kCallback];
          this._deflate.close();
          this._deflate = null;
          if (callback) {
            callback(
              new Error(
                "The deflate stream was closed while data was being processed"
              )
            );
          }
        }
      }
      /**
       *  Accept an extension negotiation offer.
       *
       * @param {Array} offers The extension negotiation offers
       * @return {Object} Accepted configuration
       * @private
       */
      acceptAsServer(offers) {
        const opts = this._options;
        const accepted = offers.find((params) => {
          if (opts.serverNoContextTakeover === false && params.server_no_context_takeover || params.server_max_window_bits && (opts.serverMaxWindowBits === false || typeof opts.serverMaxWindowBits === "number" && opts.serverMaxWindowBits > params.server_max_window_bits) || typeof opts.clientMaxWindowBits === "number" && (typeof params.client_max_window_bits === "number" ? opts.clientMaxWindowBits > params.client_max_window_bits : !params.client_max_window_bits)) {
            return false;
          }
          return true;
        });
        if (!accepted) {
          throw new Error("None of the extension offers can be accepted");
        }
        if (opts.serverNoContextTakeover) {
          accepted.server_no_context_takeover = true;
        }
        if (opts.clientNoContextTakeover) {
          accepted.client_no_context_takeover = true;
        }
        if (typeof opts.serverMaxWindowBits === "number") {
          accepted.server_max_window_bits = opts.serverMaxWindowBits;
        }
        if (typeof opts.clientMaxWindowBits === "number") {
          accepted.client_max_window_bits = opts.clientMaxWindowBits;
        } else if (accepted.client_max_window_bits === true || opts.clientMaxWindowBits === false) {
          delete accepted.client_max_window_bits;
        }
        return accepted;
      }
      /**
       * Accept the extension negotiation response.
       *
       * @param {Array} response The extension negotiation response
       * @return {Object} Accepted configuration
       * @private
       */
      acceptAsClient(response) {
        const params = response[0];
        if (this._options.clientNoContextTakeover === false && params.client_no_context_takeover) {
          throw new Error('Unexpected parameter "client_no_context_takeover"');
        }
        if (!params.client_max_window_bits) {
          if (typeof this._options.clientMaxWindowBits === "number") {
            params.client_max_window_bits = this._options.clientMaxWindowBits;
          }
        } else if (this._options.clientMaxWindowBits === false || typeof this._options.clientMaxWindowBits === "number" && params.client_max_window_bits > this._options.clientMaxWindowBits) {
          throw new Error(
            'Unexpected or invalid parameter "client_max_window_bits"'
          );
        }
        return params;
      }
      /**
       * Normalize parameters.
       *
       * @param {Array} configurations The extension negotiation offers/reponse
       * @return {Array} The offers/response with normalized parameters
       * @private
       */
      normalizeParams(configurations) {
        configurations.forEach((params) => {
          Object.keys(params).forEach((key) => {
            let value = params[key];
            if (value.length > 1) {
              throw new Error(`Parameter "${key}" must have only a single value`);
            }
            value = value[0];
            if (key === "client_max_window_bits") {
              if (value !== true) {
                const num = +value;
                if (!Number.isInteger(num) || num < 8 || num > 15) {
                  throw new TypeError(
                    `Invalid value for parameter "${key}": ${value}`
                  );
                }
                value = num;
              } else if (!this._isServer) {
                throw new TypeError(
                  `Invalid value for parameter "${key}": ${value}`
                );
              }
            } else if (key === "server_max_window_bits") {
              const num = +value;
              if (!Number.isInteger(num) || num < 8 || num > 15) {
                throw new TypeError(
                  `Invalid value for parameter "${key}": ${value}`
                );
              }
              value = num;
            } else if (key === "client_no_context_takeover" || key === "server_no_context_takeover") {
              if (value !== true) {
                throw new TypeError(
                  `Invalid value for parameter "${key}": ${value}`
                );
              }
            } else {
              throw new Error(`Unknown parameter "${key}"`);
            }
            params[key] = value;
          });
        });
        return configurations;
      }
      /**
       * Decompress data. Concurrency limited.
       *
       * @param {Buffer} data Compressed data
       * @param {Boolean} fin Specifies whether or not this is the last fragment
       * @param {Function} callback Callback
       * @public
       */
      decompress(data, fin, callback) {
        zlibLimiter.add((done) => {
          this._decompress(data, fin, (err, result) => {
            done();
            callback(err, result);
          });
        });
      }
      /**
       * Compress data. Concurrency limited.
       *
       * @param {(Buffer|String)} data Data to compress
       * @param {Boolean} fin Specifies whether or not this is the last fragment
       * @param {Function} callback Callback
       * @public
       */
      compress(data, fin, callback) {
        zlibLimiter.add((done) => {
          this._compress(data, fin, (err, result) => {
            done();
            callback(err, result);
          });
        });
      }
      /**
       * Decompress data.
       *
       * @param {Buffer} data Compressed data
       * @param {Boolean} fin Specifies whether or not this is the last fragment
       * @param {Function} callback Callback
       * @private
       */
      _decompress(data, fin, callback) {
        const endpoint = this._isServer ? "client" : "server";
        if (!this._inflate) {
          const key = `${endpoint}_max_window_bits`;
          const windowBits = typeof this.params[key] !== "number" ? zlib.Z_DEFAULT_WINDOWBITS : this.params[key];
          this._inflate = zlib.createInflateRaw({
            ...this._options.zlibInflateOptions,
            windowBits
          });
          this._inflate[kPerMessageDeflate] = this;
          this._inflate[kTotalLength] = 0;
          this._inflate[kBuffers] = [];
          this._inflate.on("error", inflateOnError);
          this._inflate.on("data", inflateOnData);
        }
        this._inflate[kCallback] = callback;
        this._inflate.write(data);
        if (fin) this._inflate.write(TRAILER);
        this._inflate.flush(() => {
          const err = this._inflate[kError];
          if (err) {
            this._inflate.close();
            this._inflate = null;
            callback(err);
            return;
          }
          const data2 = bufferUtil.concat(
            this._inflate[kBuffers],
            this._inflate[kTotalLength]
          );
          if (this._inflate._readableState.endEmitted) {
            this._inflate.close();
            this._inflate = null;
          } else {
            this._inflate[kTotalLength] = 0;
            this._inflate[kBuffers] = [];
            if (fin && this.params[`${endpoint}_no_context_takeover`]) {
              this._inflate.reset();
            }
          }
          callback(null, data2);
        });
      }
      /**
       * Compress data.
       *
       * @param {(Buffer|String)} data Data to compress
       * @param {Boolean} fin Specifies whether or not this is the last fragment
       * @param {Function} callback Callback
       * @private
       */
      _compress(data, fin, callback) {
        const endpoint = this._isServer ? "server" : "client";
        if (!this._deflate) {
          const key = `${endpoint}_max_window_bits`;
          const windowBits = typeof this.params[key] !== "number" ? zlib.Z_DEFAULT_WINDOWBITS : this.params[key];
          this._deflate = zlib.createDeflateRaw({
            ...this._options.zlibDeflateOptions,
            windowBits
          });
          this._deflate[kTotalLength] = 0;
          this._deflate[kBuffers] = [];
          this._deflate.on("data", deflateOnData);
        }
        this._deflate[kCallback] = callback;
        this._deflate.write(data);
        this._deflate.flush(zlib.Z_SYNC_FLUSH, () => {
          if (!this._deflate) {
            return;
          }
          let data2 = bufferUtil.concat(
            this._deflate[kBuffers],
            this._deflate[kTotalLength]
          );
          if (fin) {
            data2 = new FastBuffer(data2.buffer, data2.byteOffset, data2.length - 4);
          }
          this._deflate[kCallback] = null;
          this._deflate[kTotalLength] = 0;
          this._deflate[kBuffers] = [];
          if (fin && this.params[`${endpoint}_no_context_takeover`]) {
            this._deflate.reset();
          }
          callback(null, data2);
        });
      }
    };
    module2.exports = PerMessageDeflate;
    function deflateOnData(chunk) {
      this[kBuffers].push(chunk);
      this[kTotalLength] += chunk.length;
    }
    function inflateOnData(chunk) {
      this[kTotalLength] += chunk.length;
      if (this[kPerMessageDeflate]._maxPayload < 1 || this[kTotalLength] <= this[kPerMessageDeflate]._maxPayload) {
        this[kBuffers].push(chunk);
        return;
      }
      this[kError] = new RangeError("Max payload size exceeded");
      this[kError].code = "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH";
      this[kError][kStatusCode] = 1009;
      this.removeListener("data", inflateOnData);
      this.reset();
    }
    function inflateOnError(err) {
      this[kPerMessageDeflate]._inflate = null;
      if (this[kError]) {
        this[kCallback](this[kError]);
        return;
      }
      err[kStatusCode] = 1007;
      this[kCallback](err);
    }
  }
});

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/validation.js
var require_validation = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/validation.js"(exports2, module2) {
    "use strict";
    var { isUtf8 } = require("buffer");
    var { hasBlob } = require_constants();
    var tokenChars = [
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      // 0 - 15
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      // 16 - 31
      0,
      1,
      0,
      1,
      1,
      1,
      1,
      1,
      0,
      0,
      1,
      1,
      0,
      1,
      1,
      0,
      // 32 - 47
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      0,
      0,
      0,
      0,
      0,
      0,
      // 48 - 63
      0,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      // 64 - 79
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      0,
      0,
      0,
      1,
      1,
      // 80 - 95
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      // 96 - 111
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      1,
      0,
      1,
      0,
      1,
      0
      // 112 - 127
    ];
    function isValidStatusCode(code) {
      return code >= 1e3 && code <= 1014 && code !== 1004 && code !== 1005 && code !== 1006 || code >= 3e3 && code <= 4999;
    }
    function _isValidUTF8(buf) {
      const len = buf.length;
      let i = 0;
      while (i < len) {
        if ((buf[i] & 128) === 0) {
          i++;
        } else if ((buf[i] & 224) === 192) {
          if (i + 1 === len || (buf[i + 1] & 192) !== 128 || (buf[i] & 254) === 192) {
            return false;
          }
          i += 2;
        } else if ((buf[i] & 240) === 224) {
          if (i + 2 >= len || (buf[i + 1] & 192) !== 128 || (buf[i + 2] & 192) !== 128 || buf[i] === 224 && (buf[i + 1] & 224) === 128 || // Overlong
          buf[i] === 237 && (buf[i + 1] & 224) === 160) {
            return false;
          }
          i += 3;
        } else if ((buf[i] & 248) === 240) {
          if (i + 3 >= len || (buf[i + 1] & 192) !== 128 || (buf[i + 2] & 192) !== 128 || (buf[i + 3] & 192) !== 128 || buf[i] === 240 && (buf[i + 1] & 240) === 128 || // Overlong
          buf[i] === 244 && buf[i + 1] > 143 || buf[i] > 244) {
            return false;
          }
          i += 4;
        } else {
          return false;
        }
      }
      return true;
    }
    function isBlob(value) {
      return hasBlob && typeof value === "object" && typeof value.arrayBuffer === "function" && typeof value.type === "string" && typeof value.stream === "function" && (value[Symbol.toStringTag] === "Blob" || value[Symbol.toStringTag] === "File");
    }
    module2.exports = {
      isBlob,
      isValidStatusCode,
      isValidUTF8: _isValidUTF8,
      tokenChars
    };
    if (isUtf8) {
      module2.exports.isValidUTF8 = function(buf) {
        return buf.length < 24 ? _isValidUTF8(buf) : isUtf8(buf);
      };
    } else if (!process.env.WS_NO_UTF_8_VALIDATE) {
      try {
        const isValidUTF8 = require("utf-8-validate");
        module2.exports.isValidUTF8 = function(buf) {
          return buf.length < 32 ? _isValidUTF8(buf) : isValidUTF8(buf);
        };
      } catch (e) {
      }
    }
  }
});

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/receiver.js
var require_receiver = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/receiver.js"(exports2, module2) {
    "use strict";
    var { Writable } = require("stream");
    var PerMessageDeflate = require_permessage_deflate();
    var {
      BINARY_TYPES,
      EMPTY_BUFFER,
      kStatusCode,
      kWebSocket
    } = require_constants();
    var { concat, toArrayBuffer, unmask } = require_buffer_util();
    var { isValidStatusCode, isValidUTF8 } = require_validation();
    var FastBuffer = Buffer[Symbol.species];
    var GET_INFO = 0;
    var GET_PAYLOAD_LENGTH_16 = 1;
    var GET_PAYLOAD_LENGTH_64 = 2;
    var GET_MASK = 3;
    var GET_DATA = 4;
    var INFLATING = 5;
    var DEFER_EVENT = 6;
    var Receiver = class extends Writable {
      /**
       * Creates a Receiver instance.
       *
       * @param {Object} [options] Options object
       * @param {Boolean} [options.allowSynchronousEvents=true] Specifies whether
       *     any of the `'message'`, `'ping'`, and `'pong'` events can be emitted
       *     multiple times in the same tick
       * @param {String} [options.binaryType=nodebuffer] The type for binary data
       * @param {Object} [options.extensions] An object containing the negotiated
       *     extensions
       * @param {Boolean} [options.isServer=false] Specifies whether to operate in
       *     client or server mode
       * @param {Number} [options.maxBufferedChunks=0] The maximum number of
       *     buffered data chunks
       * @param {Number} [options.maxFragments=0] The maximum number of message
       *     fragments
       * @param {Number} [options.maxPayload=0] The maximum allowed message length
       * @param {Boolean} [options.skipUTF8Validation=false] Specifies whether or
       *     not to skip UTF-8 validation for text and close messages
       */
      constructor(options = {}) {
        super();
        this._allowSynchronousEvents = options.allowSynchronousEvents !== void 0 ? options.allowSynchronousEvents : true;
        this._binaryType = options.binaryType || BINARY_TYPES[0];
        this._extensions = options.extensions || {};
        this._isServer = !!options.isServer;
        this._maxBufferedChunks = options.maxBufferedChunks | 0;
        this._maxFragments = options.maxFragments | 0;
        this._maxPayload = options.maxPayload | 0;
        this._skipUTF8Validation = !!options.skipUTF8Validation;
        this[kWebSocket] = void 0;
        this._bufferedBytes = 0;
        this._buffers = [];
        this._compressed = false;
        this._payloadLength = 0;
        this._mask = void 0;
        this._fragmented = 0;
        this._masked = false;
        this._fin = false;
        this._opcode = 0;
        this._totalPayloadLength = 0;
        this._messageLength = 0;
        this._numFragments = 0;
        this._fragments = [];
        this._errored = false;
        this._loop = false;
        this._state = GET_INFO;
      }
      /**
       * Implements `Writable.prototype._write()`.
       *
       * @param {Buffer} chunk The chunk of data to write
       * @param {String} encoding The character encoding of `chunk`
       * @param {Function} cb Callback
       * @private
       */
      _write(chunk, encoding, cb) {
        if (this._opcode === 8 && this._state == GET_INFO) return cb();
        if (this._maxBufferedChunks > 0 && this._buffers.length >= this._maxBufferedChunks) {
          cb(
            this.createError(
              RangeError,
              "Too many buffered chunks",
              false,
              1008,
              "WS_ERR_TOO_MANY_BUFFERED_PARTS"
            )
          );
          return;
        }
        this._bufferedBytes += chunk.length;
        this._buffers.push(chunk);
        this.startLoop(cb);
      }
      /**
       * Consumes `n` bytes from the buffered data.
       *
       * @param {Number} n The number of bytes to consume
       * @return {Buffer} The consumed bytes
       * @private
       */
      consume(n) {
        this._bufferedBytes -= n;
        if (n === this._buffers[0].length) return this._buffers.shift();
        if (n < this._buffers[0].length) {
          const buf = this._buffers[0];
          this._buffers[0] = new FastBuffer(
            buf.buffer,
            buf.byteOffset + n,
            buf.length - n
          );
          return new FastBuffer(buf.buffer, buf.byteOffset, n);
        }
        const dst = Buffer.allocUnsafe(n);
        do {
          const buf = this._buffers[0];
          const offset = dst.length - n;
          if (n >= buf.length) {
            dst.set(this._buffers.shift(), offset);
          } else {
            dst.set(new Uint8Array(buf.buffer, buf.byteOffset, n), offset);
            this._buffers[0] = new FastBuffer(
              buf.buffer,
              buf.byteOffset + n,
              buf.length - n
            );
          }
          n -= buf.length;
        } while (n > 0);
        return dst;
      }
      /**
       * Starts the parsing loop.
       *
       * @param {Function} cb Callback
       * @private
       */
      startLoop(cb) {
        this._loop = true;
        do {
          switch (this._state) {
            case GET_INFO:
              this.getInfo(cb);
              break;
            case GET_PAYLOAD_LENGTH_16:
              this.getPayloadLength16(cb);
              break;
            case GET_PAYLOAD_LENGTH_64:
              this.getPayloadLength64(cb);
              break;
            case GET_MASK:
              this.getMask();
              break;
            case GET_DATA:
              this.getData(cb);
              break;
            case INFLATING:
            case DEFER_EVENT:
              this._loop = false;
              return;
          }
        } while (this._loop);
        if (!this._errored) cb();
      }
      /**
       * Reads the first two bytes of a frame.
       *
       * @param {Function} cb Callback
       * @private
       */
      getInfo(cb) {
        if (this._bufferedBytes < 2) {
          this._loop = false;
          return;
        }
        const buf = this.consume(2);
        if ((buf[0] & 48) !== 0) {
          const error = this.createError(
            RangeError,
            "RSV2 and RSV3 must be clear",
            true,
            1002,
            "WS_ERR_UNEXPECTED_RSV_2_3"
          );
          cb(error);
          return;
        }
        const compressed = (buf[0] & 64) === 64;
        if (compressed && !this._extensions[PerMessageDeflate.extensionName]) {
          const error = this.createError(
            RangeError,
            "RSV1 must be clear",
            true,
            1002,
            "WS_ERR_UNEXPECTED_RSV_1"
          );
          cb(error);
          return;
        }
        this._fin = (buf[0] & 128) === 128;
        this._opcode = buf[0] & 15;
        this._payloadLength = buf[1] & 127;
        if (this._opcode === 0) {
          if (compressed) {
            const error = this.createError(
              RangeError,
              "RSV1 must be clear",
              true,
              1002,
              "WS_ERR_UNEXPECTED_RSV_1"
            );
            cb(error);
            return;
          }
          if (!this._fragmented) {
            const error = this.createError(
              RangeError,
              "invalid opcode 0",
              true,
              1002,
              "WS_ERR_INVALID_OPCODE"
            );
            cb(error);
            return;
          }
          this._opcode = this._fragmented;
        } else if (this._opcode === 1 || this._opcode === 2) {
          if (this._fragmented) {
            const error = this.createError(
              RangeError,
              `invalid opcode ${this._opcode}`,
              true,
              1002,
              "WS_ERR_INVALID_OPCODE"
            );
            cb(error);
            return;
          }
          this._compressed = compressed;
        } else if (this._opcode > 7 && this._opcode < 11) {
          if (!this._fin) {
            const error = this.createError(
              RangeError,
              "FIN must be set",
              true,
              1002,
              "WS_ERR_EXPECTED_FIN"
            );
            cb(error);
            return;
          }
          if (compressed) {
            const error = this.createError(
              RangeError,
              "RSV1 must be clear",
              true,
              1002,
              "WS_ERR_UNEXPECTED_RSV_1"
            );
            cb(error);
            return;
          }
          if (this._payloadLength > 125 || this._opcode === 8 && this._payloadLength === 1) {
            const error = this.createError(
              RangeError,
              `invalid payload length ${this._payloadLength}`,
              true,
              1002,
              "WS_ERR_INVALID_CONTROL_PAYLOAD_LENGTH"
            );
            cb(error);
            return;
          }
        } else {
          const error = this.createError(
            RangeError,
            `invalid opcode ${this._opcode}`,
            true,
            1002,
            "WS_ERR_INVALID_OPCODE"
          );
          cb(error);
          return;
        }
        if (!this._fin && !this._fragmented) this._fragmented = this._opcode;
        this._masked = (buf[1] & 128) === 128;
        if (this._isServer) {
          if (!this._masked) {
            const error = this.createError(
              RangeError,
              "MASK must be set",
              true,
              1002,
              "WS_ERR_EXPECTED_MASK"
            );
            cb(error);
            return;
          }
        } else if (this._masked) {
          const error = this.createError(
            RangeError,
            "MASK must be clear",
            true,
            1002,
            "WS_ERR_UNEXPECTED_MASK"
          );
          cb(error);
          return;
        }
        if (this._payloadLength === 126) this._state = GET_PAYLOAD_LENGTH_16;
        else if (this._payloadLength === 127) this._state = GET_PAYLOAD_LENGTH_64;
        else this.haveLength(cb);
      }
      /**
       * Gets extended payload length (7+16).
       *
       * @param {Function} cb Callback
       * @private
       */
      getPayloadLength16(cb) {
        if (this._bufferedBytes < 2) {
          this._loop = false;
          return;
        }
        this._payloadLength = this.consume(2).readUInt16BE(0);
        this.haveLength(cb);
      }
      /**
       * Gets extended payload length (7+64).
       *
       * @param {Function} cb Callback
       * @private
       */
      getPayloadLength64(cb) {
        if (this._bufferedBytes < 8) {
          this._loop = false;
          return;
        }
        const buf = this.consume(8);
        const num = buf.readUInt32BE(0);
        if (num > Math.pow(2, 53 - 32) - 1) {
          const error = this.createError(
            RangeError,
            "Unsupported WebSocket frame: payload length > 2^53 - 1",
            false,
            1009,
            "WS_ERR_UNSUPPORTED_DATA_PAYLOAD_LENGTH"
          );
          cb(error);
          return;
        }
        this._payloadLength = num * Math.pow(2, 32) + buf.readUInt32BE(4);
        this.haveLength(cb);
      }
      /**
       * Payload length has been read.
       *
       * @param {Function} cb Callback
       * @private
       */
      haveLength(cb) {
        if (this._payloadLength && this._opcode < 8) {
          this._totalPayloadLength += this._payloadLength;
          if (this._totalPayloadLength > this._maxPayload && this._maxPayload > 0) {
            const error = this.createError(
              RangeError,
              "Max payload size exceeded",
              false,
              1009,
              "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH"
            );
            cb(error);
            return;
          }
        }
        if (this._masked) this._state = GET_MASK;
        else this._state = GET_DATA;
      }
      /**
       * Reads mask bytes.
       *
       * @private
       */
      getMask() {
        if (this._bufferedBytes < 4) {
          this._loop = false;
          return;
        }
        this._mask = this.consume(4);
        this._state = GET_DATA;
      }
      /**
       * Reads data bytes.
       *
       * @param {Function} cb Callback
       * @private
       */
      getData(cb) {
        let data = EMPTY_BUFFER;
        if (this._payloadLength) {
          if (this._bufferedBytes < this._payloadLength) {
            this._loop = false;
            return;
          }
          data = this.consume(this._payloadLength);
          if (this._masked && (this._mask[0] | this._mask[1] | this._mask[2] | this._mask[3]) !== 0) {
            unmask(data, this._mask);
          }
        }
        this._mask = void 0;
        if (this._opcode > 7) {
          this.controlMessage(data, cb);
          return;
        }
        if (this._maxFragments > 0 && ++this._numFragments > this._maxFragments) {
          const error = this.createError(
            RangeError,
            "Too many message fragments",
            false,
            1008,
            "WS_ERR_TOO_MANY_BUFFERED_PARTS"
          );
          cb(error);
          return;
        }
        if (this._compressed) {
          this._state = INFLATING;
          this.decompress(data, cb);
          return;
        }
        if (data.length) {
          this._messageLength = this._totalPayloadLength;
          this._fragments.push(data);
        }
        this.dataMessage(cb);
      }
      /**
       * Decompresses data.
       *
       * @param {Buffer} data Compressed data
       * @param {Function} cb Callback
       * @private
       */
      decompress(data, cb) {
        const perMessageDeflate = this._extensions[PerMessageDeflate.extensionName];
        perMessageDeflate.decompress(data, this._fin, (err, buf) => {
          if (err) return cb(err);
          if (buf.length) {
            this._messageLength += buf.length;
            if (this._messageLength > this._maxPayload && this._maxPayload > 0) {
              const error = this.createError(
                RangeError,
                "Max payload size exceeded",
                false,
                1009,
                "WS_ERR_UNSUPPORTED_MESSAGE_LENGTH"
              );
              cb(error);
              return;
            }
            this._fragments.push(buf);
          }
          this.dataMessage(cb);
          if (this._state === GET_INFO) this.startLoop(cb);
        });
      }
      /**
       * Handles a data message.
       *
       * @param {Function} cb Callback
       * @private
       */
      dataMessage(cb) {
        if (!this._fin) {
          this._state = GET_INFO;
          return;
        }
        const messageLength = this._messageLength;
        const fragments = this._fragments;
        this._totalPayloadLength = 0;
        this._messageLength = 0;
        this._fragmented = 0;
        this._numFragments = 0;
        this._fragments = [];
        if (this._opcode === 2) {
          let data;
          if (this._binaryType === "nodebuffer") {
            data = concat(fragments, messageLength);
          } else if (this._binaryType === "arraybuffer") {
            data = toArrayBuffer(concat(fragments, messageLength));
          } else if (this._binaryType === "blob") {
            data = new Blob(fragments);
          } else {
            data = fragments;
          }
          if (this._allowSynchronousEvents) {
            this.emit("message", data, true);
            this._state = GET_INFO;
          } else {
            this._state = DEFER_EVENT;
            setImmediate(() => {
              this.emit("message", data, true);
              this._state = GET_INFO;
              this.startLoop(cb);
            });
          }
        } else {
          const buf = concat(fragments, messageLength);
          if (!this._skipUTF8Validation && !isValidUTF8(buf)) {
            const error = this.createError(
              Error,
              "invalid UTF-8 sequence",
              true,
              1007,
              "WS_ERR_INVALID_UTF8"
            );
            cb(error);
            return;
          }
          if (this._state === INFLATING || this._allowSynchronousEvents) {
            this.emit("message", buf, false);
            this._state = GET_INFO;
          } else {
            this._state = DEFER_EVENT;
            setImmediate(() => {
              this.emit("message", buf, false);
              this._state = GET_INFO;
              this.startLoop(cb);
            });
          }
        }
      }
      /**
       * Handles a control message.
       *
       * @param {Buffer} data Data to handle
       * @return {(Error|RangeError|undefined)} A possible error
       * @private
       */
      controlMessage(data, cb) {
        if (this._opcode === 8) {
          if (data.length === 0) {
            this._loop = false;
            this.emit("conclude", 1005, EMPTY_BUFFER);
            this.end();
          } else {
            const code = data.readUInt16BE(0);
            if (!isValidStatusCode(code)) {
              const error = this.createError(
                RangeError,
                `invalid status code ${code}`,
                true,
                1002,
                "WS_ERR_INVALID_CLOSE_CODE"
              );
              cb(error);
              return;
            }
            const buf = new FastBuffer(
              data.buffer,
              data.byteOffset + 2,
              data.length - 2
            );
            if (!this._skipUTF8Validation && !isValidUTF8(buf)) {
              const error = this.createError(
                Error,
                "invalid UTF-8 sequence",
                true,
                1007,
                "WS_ERR_INVALID_UTF8"
              );
              cb(error);
              return;
            }
            this._loop = false;
            this.emit("conclude", code, buf);
            this.end();
          }
          this._state = GET_INFO;
          return;
        }
        if (this._allowSynchronousEvents) {
          this.emit(this._opcode === 9 ? "ping" : "pong", data);
          this._state = GET_INFO;
        } else {
          this._state = DEFER_EVENT;
          setImmediate(() => {
            this.emit(this._opcode === 9 ? "ping" : "pong", data);
            this._state = GET_INFO;
            this.startLoop(cb);
          });
        }
      }
      /**
       * Builds an error object.
       *
       * @param {function(new:Error|RangeError)} ErrorCtor The error constructor
       * @param {String} message The error message
       * @param {Boolean} prefix Specifies whether or not to add a default prefix to
       *     `message`
       * @param {Number} statusCode The status code
       * @param {String} errorCode The exposed error code
       * @return {(Error|RangeError)} The error
       * @private
       */
      createError(ErrorCtor, message, prefix, statusCode, errorCode) {
        this._loop = false;
        this._errored = true;
        const err = new ErrorCtor(
          prefix ? `Invalid WebSocket frame: ${message}` : message
        );
        Error.captureStackTrace(err, this.createError);
        err.code = errorCode;
        err[kStatusCode] = statusCode;
        return err;
      }
    };
    module2.exports = Receiver;
  }
});

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/sender.js
var require_sender = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/sender.js"(exports2, module2) {
    "use strict";
    var { Duplex } = require("stream");
    var { randomFillSync } = require("crypto");
    var {
      types: { isUint8Array }
    } = require("util");
    var PerMessageDeflate = require_permessage_deflate();
    var { EMPTY_BUFFER, kWebSocket, NOOP } = require_constants();
    var { isBlob, isValidStatusCode } = require_validation();
    var { mask: applyMask, toBuffer } = require_buffer_util();
    var kByteLength = Symbol("kByteLength");
    var maskBuffer = Buffer.alloc(4);
    var RANDOM_POOL_SIZE = 8 * 1024;
    var randomPool;
    var randomPoolPointer = RANDOM_POOL_SIZE;
    var DEFAULT = 0;
    var DEFLATING = 1;
    var GET_BLOB_DATA = 2;
    var Sender = class _Sender {
      /**
       * Creates a Sender instance.
       *
       * @param {Duplex} socket The connection socket
       * @param {Object} [extensions] An object containing the negotiated extensions
       * @param {Function} [generateMask] The function used to generate the masking
       *     key
       */
      constructor(socket, extensions, generateMask) {
        this._extensions = extensions || {};
        if (generateMask) {
          this._generateMask = generateMask;
          this._maskBuffer = Buffer.alloc(4);
        }
        this._socket = socket;
        this._firstFragment = true;
        this._compress = false;
        this._bufferedBytes = 0;
        this._queue = [];
        this._state = DEFAULT;
        this.onerror = NOOP;
        this[kWebSocket] = void 0;
      }
      /**
       * Frames a piece of data according to the HyBi WebSocket protocol.
       *
       * @param {(Buffer|String)} data The data to frame
       * @param {Object} options Options object
       * @param {Boolean} [options.fin=false] Specifies whether or not to set the
       *     FIN bit
       * @param {Function} [options.generateMask] The function used to generate the
       *     masking key
       * @param {Boolean} [options.mask=false] Specifies whether or not to mask
       *     `data`
       * @param {Buffer} [options.maskBuffer] The buffer used to store the masking
       *     key
       * @param {Number} options.opcode The opcode
       * @param {Boolean} [options.readOnly=false] Specifies whether `data` can be
       *     modified
       * @param {Boolean} [options.rsv1=false] Specifies whether or not to set the
       *     RSV1 bit
       * @return {(Buffer|String)[]} The framed data
       * @public
       */
      static frame(data, options) {
        let mask;
        let merge = false;
        let offset = 2;
        let skipMasking = false;
        if (options.mask) {
          mask = options.maskBuffer || maskBuffer;
          if (options.generateMask) {
            options.generateMask(mask);
          } else {
            if (randomPoolPointer === RANDOM_POOL_SIZE) {
              if (randomPool === void 0) {
                randomPool = Buffer.alloc(RANDOM_POOL_SIZE);
              }
              randomFillSync(randomPool, 0, RANDOM_POOL_SIZE);
              randomPoolPointer = 0;
            }
            mask[0] = randomPool[randomPoolPointer++];
            mask[1] = randomPool[randomPoolPointer++];
            mask[2] = randomPool[randomPoolPointer++];
            mask[3] = randomPool[randomPoolPointer++];
          }
          skipMasking = (mask[0] | mask[1] | mask[2] | mask[3]) === 0;
          offset = 6;
        }
        let dataLength;
        if (typeof data === "string") {
          if ((!options.mask || skipMasking) && options[kByteLength] !== void 0) {
            dataLength = options[kByteLength];
          } else {
            data = Buffer.from(data);
            dataLength = data.length;
          }
        } else {
          dataLength = data.length;
          merge = options.mask && options.readOnly && !skipMasking;
        }
        let payloadLength = dataLength;
        if (dataLength >= 65536) {
          offset += 8;
          payloadLength = 127;
        } else if (dataLength > 125) {
          offset += 2;
          payloadLength = 126;
        }
        const target = Buffer.allocUnsafe(merge ? dataLength + offset : offset);
        target[0] = options.fin ? options.opcode | 128 : options.opcode;
        if (options.rsv1) target[0] |= 64;
        target[1] = payloadLength;
        if (payloadLength === 126) {
          target.writeUInt16BE(dataLength, 2);
        } else if (payloadLength === 127) {
          target[2] = target[3] = 0;
          target.writeUIntBE(dataLength, 4, 6);
        }
        if (!options.mask) {
          return dataLength ? [target, data] : [target];
        }
        target[1] |= 128;
        target[offset - 4] = mask[0];
        target[offset - 3] = mask[1];
        target[offset - 2] = mask[2];
        target[offset - 1] = mask[3];
        if (!dataLength) return [target];
        if (skipMasking) return [target, data];
        if (merge) {
          applyMask(data, mask, target, offset, dataLength);
          return [target];
        }
        applyMask(data, mask, data, 0, dataLength);
        return [target, data];
      }
      /**
       * Sends a close message to the other peer.
       *
       * @param {Number} [code] The status code component of the body
       * @param {(String|Buffer)} [data] The message component of the body
       * @param {Boolean} [mask=false] Specifies whether or not to mask the message
       * @param {Function} [cb] Callback
       * @public
       */
      close(code, data, mask, cb) {
        let buf;
        if (code === void 0) {
          buf = EMPTY_BUFFER;
        } else if (typeof code !== "number" || !isValidStatusCode(code)) {
          throw new TypeError("First argument must be a valid error code number");
        } else if (data === void 0 || !data.length) {
          buf = Buffer.allocUnsafe(2);
          buf.writeUInt16BE(code, 0);
        } else {
          const length = Buffer.byteLength(data);
          if (length > 123) {
            throw new RangeError("The message must not be greater than 123 bytes");
          }
          buf = Buffer.allocUnsafe(2 + length);
          buf.writeUInt16BE(code, 0);
          if (typeof data === "string") {
            buf.write(data, 2);
          } else if (isUint8Array(data)) {
            buf.set(data, 2);
          } else {
            throw new TypeError("Second argument must be a string or a Uint8Array");
          }
        }
        const options = {
          [kByteLength]: buf.length,
          fin: true,
          generateMask: this._generateMask,
          mask,
          maskBuffer: this._maskBuffer,
          opcode: 8,
          readOnly: false,
          rsv1: false
        };
        if (this._state !== DEFAULT) {
          this.enqueue([this.dispatch, buf, false, options, cb]);
        } else {
          this.sendFrame(_Sender.frame(buf, options), cb);
        }
      }
      /**
       * Sends a ping message to the other peer.
       *
       * @param {*} data The message to send
       * @param {Boolean} [mask=false] Specifies whether or not to mask `data`
       * @param {Function} [cb] Callback
       * @public
       */
      ping(data, mask, cb) {
        let byteLength;
        let readOnly;
        if (typeof data === "string") {
          byteLength = Buffer.byteLength(data);
          readOnly = false;
        } else if (isBlob(data)) {
          byteLength = data.size;
          readOnly = false;
        } else {
          data = toBuffer(data);
          byteLength = data.length;
          readOnly = toBuffer.readOnly;
        }
        if (byteLength > 125) {
          throw new RangeError("The data size must not be greater than 125 bytes");
        }
        const options = {
          [kByteLength]: byteLength,
          fin: true,
          generateMask: this._generateMask,
          mask,
          maskBuffer: this._maskBuffer,
          opcode: 9,
          readOnly,
          rsv1: false
        };
        if (isBlob(data)) {
          if (this._state !== DEFAULT) {
            this.enqueue([this.getBlobData, data, false, options, cb]);
          } else {
            this.getBlobData(data, false, options, cb);
          }
        } else if (this._state !== DEFAULT) {
          this.enqueue([this.dispatch, data, false, options, cb]);
        } else {
          this.sendFrame(_Sender.frame(data, options), cb);
        }
      }
      /**
       * Sends a pong message to the other peer.
       *
       * @param {*} data The message to send
       * @param {Boolean} [mask=false] Specifies whether or not to mask `data`
       * @param {Function} [cb] Callback
       * @public
       */
      pong(data, mask, cb) {
        let byteLength;
        let readOnly;
        if (typeof data === "string") {
          byteLength = Buffer.byteLength(data);
          readOnly = false;
        } else if (isBlob(data)) {
          byteLength = data.size;
          readOnly = false;
        } else {
          data = toBuffer(data);
          byteLength = data.length;
          readOnly = toBuffer.readOnly;
        }
        if (byteLength > 125) {
          throw new RangeError("The data size must not be greater than 125 bytes");
        }
        const options = {
          [kByteLength]: byteLength,
          fin: true,
          generateMask: this._generateMask,
          mask,
          maskBuffer: this._maskBuffer,
          opcode: 10,
          readOnly,
          rsv1: false
        };
        if (isBlob(data)) {
          if (this._state !== DEFAULT) {
            this.enqueue([this.getBlobData, data, false, options, cb]);
          } else {
            this.getBlobData(data, false, options, cb);
          }
        } else if (this._state !== DEFAULT) {
          this.enqueue([this.dispatch, data, false, options, cb]);
        } else {
          this.sendFrame(_Sender.frame(data, options), cb);
        }
      }
      /**
       * Sends a data message to the other peer.
       *
       * @param {*} data The message to send
       * @param {Object} options Options object
       * @param {Boolean} [options.binary=false] Specifies whether `data` is binary
       *     or text
       * @param {Boolean} [options.compress=false] Specifies whether or not to
       *     compress `data`
       * @param {Boolean} [options.fin=false] Specifies whether the fragment is the
       *     last one
       * @param {Boolean} [options.mask=false] Specifies whether or not to mask
       *     `data`
       * @param {Function} [cb] Callback
       * @public
       */
      send(data, options, cb) {
        const perMessageDeflate = this._extensions[PerMessageDeflate.extensionName];
        let opcode = options.binary ? 2 : 1;
        let rsv1 = options.compress;
        let byteLength;
        let readOnly;
        if (typeof data === "string") {
          byteLength = Buffer.byteLength(data);
          readOnly = false;
        } else if (isBlob(data)) {
          byteLength = data.size;
          readOnly = false;
        } else {
          data = toBuffer(data);
          byteLength = data.length;
          readOnly = toBuffer.readOnly;
        }
        if (this._firstFragment) {
          this._firstFragment = false;
          if (rsv1 && perMessageDeflate && perMessageDeflate.params[perMessageDeflate._isServer ? "server_no_context_takeover" : "client_no_context_takeover"]) {
            rsv1 = byteLength >= perMessageDeflate._threshold;
          }
          this._compress = rsv1;
        } else {
          rsv1 = false;
          opcode = 0;
        }
        if (options.fin) this._firstFragment = true;
        const opts = {
          [kByteLength]: byteLength,
          fin: options.fin,
          generateMask: this._generateMask,
          mask: options.mask,
          maskBuffer: this._maskBuffer,
          opcode,
          readOnly,
          rsv1
        };
        if (isBlob(data)) {
          if (this._state !== DEFAULT) {
            this.enqueue([this.getBlobData, data, this._compress, opts, cb]);
          } else {
            this.getBlobData(data, this._compress, opts, cb);
          }
        } else if (this._state !== DEFAULT) {
          this.enqueue([this.dispatch, data, this._compress, opts, cb]);
        } else {
          this.dispatch(data, this._compress, opts, cb);
        }
      }
      /**
       * Gets the contents of a blob as binary data.
       *
       * @param {Blob} blob The blob
       * @param {Boolean} [compress=false] Specifies whether or not to compress
       *     the data
       * @param {Object} options Options object
       * @param {Boolean} [options.fin=false] Specifies whether or not to set the
       *     FIN bit
       * @param {Function} [options.generateMask] The function used to generate the
       *     masking key
       * @param {Boolean} [options.mask=false] Specifies whether or not to mask
       *     `data`
       * @param {Buffer} [options.maskBuffer] The buffer used to store the masking
       *     key
       * @param {Number} options.opcode The opcode
       * @param {Boolean} [options.readOnly=false] Specifies whether `data` can be
       *     modified
       * @param {Boolean} [options.rsv1=false] Specifies whether or not to set the
       *     RSV1 bit
       * @param {Function} [cb] Callback
       * @private
       */
      getBlobData(blob, compress, options, cb) {
        this._bufferedBytes += options[kByteLength];
        this._state = GET_BLOB_DATA;
        blob.arrayBuffer().then((arrayBuffer) => {
          if (this._socket.destroyed) {
            const err = new Error(
              "The socket was closed while the blob was being read"
            );
            process.nextTick(callCallbacks, this, err, cb);
            return;
          }
          this._bufferedBytes -= options[kByteLength];
          const data = toBuffer(arrayBuffer);
          if (!compress) {
            this._state = DEFAULT;
            this.sendFrame(_Sender.frame(data, options), cb);
            this.dequeue();
          } else {
            this.dispatch(data, compress, options, cb);
          }
        }).catch((err) => {
          process.nextTick(onError, this, err, cb);
        });
      }
      /**
       * Dispatches a message.
       *
       * @param {(Buffer|String)} data The message to send
       * @param {Boolean} [compress=false] Specifies whether or not to compress
       *     `data`
       * @param {Object} options Options object
       * @param {Boolean} [options.fin=false] Specifies whether or not to set the
       *     FIN bit
       * @param {Function} [options.generateMask] The function used to generate the
       *     masking key
       * @param {Boolean} [options.mask=false] Specifies whether or not to mask
       *     `data`
       * @param {Buffer} [options.maskBuffer] The buffer used to store the masking
       *     key
       * @param {Number} options.opcode The opcode
       * @param {Boolean} [options.readOnly=false] Specifies whether `data` can be
       *     modified
       * @param {Boolean} [options.rsv1=false] Specifies whether or not to set the
       *     RSV1 bit
       * @param {Function} [cb] Callback
       * @private
       */
      dispatch(data, compress, options, cb) {
        if (!compress) {
          this.sendFrame(_Sender.frame(data, options), cb);
          return;
        }
        const perMessageDeflate = this._extensions[PerMessageDeflate.extensionName];
        this._bufferedBytes += options[kByteLength];
        this._state = DEFLATING;
        perMessageDeflate.compress(data, options.fin, (_, buf) => {
          if (this._socket.destroyed) {
            const err = new Error(
              "The socket was closed while data was being compressed"
            );
            callCallbacks(this, err, cb);
            return;
          }
          this._bufferedBytes -= options[kByteLength];
          this._state = DEFAULT;
          options.readOnly = false;
          this.sendFrame(_Sender.frame(buf, options), cb);
          this.dequeue();
        });
      }
      /**
       * Executes queued send operations.
       *
       * @private
       */
      dequeue() {
        while (this._state === DEFAULT && this._queue.length) {
          const params = this._queue.shift();
          this._bufferedBytes -= params[3][kByteLength];
          Reflect.apply(params[0], this, params.slice(1));
        }
      }
      /**
       * Enqueues a send operation.
       *
       * @param {Array} params Send operation parameters.
       * @private
       */
      enqueue(params) {
        this._bufferedBytes += params[3][kByteLength];
        this._queue.push(params);
      }
      /**
       * Sends a frame.
       *
       * @param {(Buffer | String)[]} list The frame to send
       * @param {Function} [cb] Callback
       * @private
       */
      sendFrame(list, cb) {
        if (list.length === 2) {
          this._socket.cork();
          this._socket.write(list[0]);
          this._socket.write(list[1], cb);
          this._socket.uncork();
        } else {
          this._socket.write(list[0], cb);
        }
      }
    };
    module2.exports = Sender;
    function callCallbacks(sender, err, cb) {
      if (typeof cb === "function") cb(err);
      for (let i = 0; i < sender._queue.length; i++) {
        const params = sender._queue[i];
        const callback = params[params.length - 1];
        if (typeof callback === "function") callback(err);
      }
    }
    function onError(sender, err, cb) {
      callCallbacks(sender, err, cb);
      sender.onerror(err);
    }
  }
});

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/event-target.js
var require_event_target = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/event-target.js"(exports2, module2) {
    "use strict";
    var { kForOnEventAttribute, kListener } = require_constants();
    var kCode = Symbol("kCode");
    var kData = Symbol("kData");
    var kError = Symbol("kError");
    var kMessage = Symbol("kMessage");
    var kReason = Symbol("kReason");
    var kTarget = Symbol("kTarget");
    var kType = Symbol("kType");
    var kWasClean = Symbol("kWasClean");
    var Event = class {
      /**
       * Create a new `Event`.
       *
       * @param {String} type The name of the event
       * @throws {TypeError} If the `type` argument is not specified
       */
      constructor(type) {
        this[kTarget] = null;
        this[kType] = type;
      }
      /**
       * @type {*}
       */
      get target() {
        return this[kTarget];
      }
      /**
       * @type {String}
       */
      get type() {
        return this[kType];
      }
    };
    Object.defineProperty(Event.prototype, "target", { enumerable: true });
    Object.defineProperty(Event.prototype, "type", { enumerable: true });
    var CloseEvent = class extends Event {
      /**
       * Create a new `CloseEvent`.
       *
       * @param {String} type The name of the event
       * @param {Object} [options] A dictionary object that allows for setting
       *     attributes via object members of the same name
       * @param {Number} [options.code=0] The status code explaining why the
       *     connection was closed
       * @param {String} [options.reason=''] A human-readable string explaining why
       *     the connection was closed
       * @param {Boolean} [options.wasClean=false] Indicates whether or not the
       *     connection was cleanly closed
       */
      constructor(type, options = {}) {
        super(type);
        this[kCode] = options.code === void 0 ? 0 : options.code;
        this[kReason] = options.reason === void 0 ? "" : options.reason;
        this[kWasClean] = options.wasClean === void 0 ? false : options.wasClean;
      }
      /**
       * @type {Number}
       */
      get code() {
        return this[kCode];
      }
      /**
       * @type {String}
       */
      get reason() {
        return this[kReason];
      }
      /**
       * @type {Boolean}
       */
      get wasClean() {
        return this[kWasClean];
      }
    };
    Object.defineProperty(CloseEvent.prototype, "code", { enumerable: true });
    Object.defineProperty(CloseEvent.prototype, "reason", { enumerable: true });
    Object.defineProperty(CloseEvent.prototype, "wasClean", { enumerable: true });
    var ErrorEvent = class extends Event {
      /**
       * Create a new `ErrorEvent`.
       *
       * @param {String} type The name of the event
       * @param {Object} [options] A dictionary object that allows for setting
       *     attributes via object members of the same name
       * @param {*} [options.error=null] The error that generated this event
       * @param {String} [options.message=''] The error message
       */
      constructor(type, options = {}) {
        super(type);
        this[kError] = options.error === void 0 ? null : options.error;
        this[kMessage] = options.message === void 0 ? "" : options.message;
      }
      /**
       * @type {*}
       */
      get error() {
        return this[kError];
      }
      /**
       * @type {String}
       */
      get message() {
        return this[kMessage];
      }
    };
    Object.defineProperty(ErrorEvent.prototype, "error", { enumerable: true });
    Object.defineProperty(ErrorEvent.prototype, "message", { enumerable: true });
    var MessageEvent = class extends Event {
      /**
       * Create a new `MessageEvent`.
       *
       * @param {String} type The name of the event
       * @param {Object} [options] A dictionary object that allows for setting
       *     attributes via object members of the same name
       * @param {*} [options.data=null] The message content
       */
      constructor(type, options = {}) {
        super(type);
        this[kData] = options.data === void 0 ? null : options.data;
      }
      /**
       * @type {*}
       */
      get data() {
        return this[kData];
      }
    };
    Object.defineProperty(MessageEvent.prototype, "data", { enumerable: true });
    var EventTarget = {
      /**
       * Register an event listener.
       *
       * @param {String} type A string representing the event type to listen for
       * @param {(Function|Object)} handler The listener to add
       * @param {Object} [options] An options object specifies characteristics about
       *     the event listener
       * @param {Boolean} [options.once=false] A `Boolean` indicating that the
       *     listener should be invoked at most once after being added. If `true`,
       *     the listener would be automatically removed when invoked.
       * @public
       */
      addEventListener(type, handler, options = {}) {
        for (const listener of this.listeners(type)) {
          if (!options[kForOnEventAttribute] && listener[kListener] === handler && !listener[kForOnEventAttribute]) {
            return;
          }
        }
        let wrapper;
        if (type === "message") {
          wrapper = function onMessage(data, isBinary) {
            const event = new MessageEvent("message", {
              data: isBinary ? data : data.toString()
            });
            event[kTarget] = this;
            callListener(handler, this, event);
          };
        } else if (type === "close") {
          wrapper = function onClose(code, message) {
            const event = new CloseEvent("close", {
              code,
              reason: message.toString(),
              wasClean: this._closeFrameReceived && this._closeFrameSent
            });
            event[kTarget] = this;
            callListener(handler, this, event);
          };
        } else if (type === "error") {
          wrapper = function onError(error) {
            const event = new ErrorEvent("error", {
              error,
              message: error.message
            });
            event[kTarget] = this;
            callListener(handler, this, event);
          };
        } else if (type === "open") {
          wrapper = function onOpen() {
            const event = new Event("open");
            event[kTarget] = this;
            callListener(handler, this, event);
          };
        } else {
          return;
        }
        wrapper[kForOnEventAttribute] = !!options[kForOnEventAttribute];
        wrapper[kListener] = handler;
        if (options.once) {
          this.once(type, wrapper);
        } else {
          this.on(type, wrapper);
        }
      },
      /**
       * Remove an event listener.
       *
       * @param {String} type A string representing the event type to remove
       * @param {(Function|Object)} handler The listener to remove
       * @public
       */
      removeEventListener(type, handler) {
        for (const listener of this.listeners(type)) {
          if (listener[kListener] === handler && !listener[kForOnEventAttribute]) {
            this.removeListener(type, listener);
            break;
          }
        }
      }
    };
    module2.exports = {
      CloseEvent,
      ErrorEvent,
      Event,
      EventTarget,
      MessageEvent
    };
    function callListener(listener, thisArg, event) {
      if (typeof listener === "object" && listener.handleEvent) {
        listener.handleEvent.call(listener, event);
      } else {
        listener.call(thisArg, event);
      }
    }
  }
});

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/extension.js
var require_extension = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/extension.js"(exports2, module2) {
    "use strict";
    var { tokenChars } = require_validation();
    function push(dest, name, elem) {
      if (dest[name] === void 0) dest[name] = [elem];
      else dest[name].push(elem);
    }
    function parse(header) {
      const offers = /* @__PURE__ */ Object.create(null);
      let params = /* @__PURE__ */ Object.create(null);
      let mustUnescape = false;
      let isEscaping = false;
      let inQuotes = false;
      let extensionName;
      let paramName;
      let start = -1;
      let code = -1;
      let end = -1;
      let i = 0;
      for (; i < header.length; i++) {
        code = header.charCodeAt(i);
        if (extensionName === void 0) {
          if (end === -1 && tokenChars[code] === 1) {
            if (start === -1) start = i;
          } else if (i !== 0 && (code === 32 || code === 9)) {
            if (end === -1 && start !== -1) end = i;
          } else if (code === 59 || code === 44) {
            if (start === -1) {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
            if (end === -1) end = i;
            const name = header.slice(start, end);
            if (code === 44) {
              push(offers, name, params);
              params = /* @__PURE__ */ Object.create(null);
            } else {
              extensionName = name;
            }
            start = end = -1;
          } else {
            throw new SyntaxError(`Unexpected character at index ${i}`);
          }
        } else if (paramName === void 0) {
          if (end === -1 && tokenChars[code] === 1) {
            if (start === -1) start = i;
          } else if (code === 32 || code === 9) {
            if (end === -1 && start !== -1) end = i;
          } else if (code === 59 || code === 44) {
            if (start === -1) {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
            if (end === -1) end = i;
            push(params, header.slice(start, end), true);
            if (code === 44) {
              push(offers, extensionName, params);
              params = /* @__PURE__ */ Object.create(null);
              extensionName = void 0;
            }
            start = end = -1;
          } else if (code === 61 && start !== -1 && end === -1) {
            paramName = header.slice(start, i);
            start = end = -1;
          } else {
            throw new SyntaxError(`Unexpected character at index ${i}`);
          }
        } else {
          if (isEscaping) {
            if (tokenChars[code] !== 1) {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
            if (start === -1) start = i;
            else if (!mustUnescape) mustUnescape = true;
            isEscaping = false;
          } else if (inQuotes) {
            if (tokenChars[code] === 1) {
              if (start === -1) start = i;
            } else if (code === 34 && start !== -1) {
              inQuotes = false;
              end = i;
            } else if (code === 92) {
              isEscaping = true;
            } else {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
          } else if (code === 34 && header.charCodeAt(i - 1) === 61) {
            inQuotes = true;
          } else if (end === -1 && tokenChars[code] === 1) {
            if (start === -1) start = i;
          } else if (start !== -1 && (code === 32 || code === 9)) {
            if (end === -1) end = i;
          } else if (code === 59 || code === 44) {
            if (start === -1) {
              throw new SyntaxError(`Unexpected character at index ${i}`);
            }
            if (end === -1) end = i;
            let value = header.slice(start, end);
            if (mustUnescape) {
              value = value.replace(/\\/g, "");
              mustUnescape = false;
            }
            push(params, paramName, value);
            if (code === 44) {
              push(offers, extensionName, params);
              params = /* @__PURE__ */ Object.create(null);
              extensionName = void 0;
            }
            paramName = void 0;
            start = end = -1;
          } else {
            throw new SyntaxError(`Unexpected character at index ${i}`);
          }
        }
      }
      if (start === -1 || inQuotes || code === 32 || code === 9) {
        throw new SyntaxError("Unexpected end of input");
      }
      if (end === -1) end = i;
      const token = header.slice(start, end);
      if (extensionName === void 0) {
        push(offers, token, params);
      } else {
        if (paramName === void 0) {
          push(params, token, true);
        } else if (mustUnescape) {
          push(params, paramName, token.replace(/\\/g, ""));
        } else {
          push(params, paramName, token);
        }
        push(offers, extensionName, params);
      }
      return offers;
    }
    function format(extensions) {
      return Object.keys(extensions).map((extension) => {
        let configurations = extensions[extension];
        if (!Array.isArray(configurations)) configurations = [configurations];
        return configurations.map((params) => {
          return [extension].concat(
            Object.keys(params).map((k) => {
              let values = params[k];
              if (!Array.isArray(values)) values = [values];
              return values.map((v) => v === true ? k : `${k}=${v}`).join("; ");
            })
          ).join("; ");
        }).join(", ");
      }).join(", ");
    }
    module2.exports = { format, parse };
  }
});

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/websocket.js
var require_websocket = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/websocket.js"(exports2, module2) {
    "use strict";
    var EventEmitter = require("events");
    var https2 = require("https");
    var http2 = require("http");
    var net = require("net");
    var querystring = require("querystring");
    var tls2 = require("tls");
    var { randomBytes: randomBytes2, createHash: createHash2 } = require("crypto");
    var { Duplex, Readable } = require("stream");
    var { URL: URL2 } = require("url");
    var PerMessageDeflate = require_permessage_deflate();
    var Receiver = require_receiver();
    var Sender = require_sender();
    var { isBlob } = require_validation();
    var {
      BINARY_TYPES,
      CLOSE_TIMEOUT,
      EMPTY_BUFFER,
      GUID,
      kForOnEventAttribute,
      kListener,
      kStatusCode,
      kWebSocket,
      NOOP
    } = require_constants();
    var {
      EventTarget: { addEventListener, removeEventListener }
    } = require_event_target();
    var { format, parse } = require_extension();
    var { toBuffer } = require_buffer_util();
    var kAborted = Symbol("kAborted");
    var protocolVersions = [8, 13];
    var readyStates = ["CONNECTING", "OPEN", "CLOSING", "CLOSED"];
    var subprotocolRegex = /^[!#$%&'*+\-.0-9A-Z^_`|a-z~]+$/;
    var WebSocket2 = class _WebSocket extends EventEmitter {
      /**
       * Create a new `WebSocket`.
       *
       * @param {(String|URL)} address The URL to which to connect
       * @param {(String|String[])} [protocols] The subprotocols
       * @param {Object} [options] Connection options
       */
      constructor(address, protocols, options) {
        super();
        this._binaryType = BINARY_TYPES[0];
        this._closeCode = 1006;
        this._closeFrameReceived = false;
        this._closeFrameSent = false;
        this._closeMessage = EMPTY_BUFFER;
        this._closeTimer = null;
        this._errorEmitted = false;
        this._extensions = {};
        this._paused = false;
        this._protocol = "";
        this._readyState = _WebSocket.CONNECTING;
        this._receiver = null;
        this._sender = null;
        this._socket = null;
        if (address !== null) {
          this._bufferedAmount = 0;
          this._isServer = false;
          this._redirects = 0;
          if (protocols === void 0) {
            if (!options || options.protocols === void 0) {
              protocols = [];
            } else if (Array.isArray(options.protocols)) {
              protocols = options.protocols;
            } else {
              protocols = [options.protocols];
            }
          } else if (!Array.isArray(protocols)) {
            if (typeof protocols === "object" && protocols !== null) {
              options = protocols;
              if (options.protocols === void 0) {
                protocols = [];
              } else if (Array.isArray(options.protocols)) {
                protocols = options.protocols;
              } else {
                protocols = [options.protocols];
              }
            } else {
              protocols = [protocols];
            }
          }
          options = initAsClient(this, address, protocols, options);
        } else {
          this._isServer = true;
        }
        if (options.autoPong) {
          this._autoPong = true;
          this._autoPongComplete = () => autoPongComplete(this);
          this._pendingAutoPongs = 0;
          this._maxPendingAutoPongs = options.maxPendingAutoPongs | 0;
        }
        this._closeTimeout = options.closeTimeout;
      }
      /**
       * For historical reasons, the custom "nodebuffer" type is used by the default
       * instead of "blob".
       *
       * @type {String}
       */
      get binaryType() {
        return this._binaryType;
      }
      set binaryType(type) {
        if (!BINARY_TYPES.includes(type)) return;
        this._binaryType = type;
        if (this._receiver) this._receiver._binaryType = type;
      }
      /**
       * @type {Number}
       */
      get bufferedAmount() {
        if (!this._socket) return this._bufferedAmount;
        return this._socket._writableState.length + this._sender._bufferedBytes;
      }
      /**
       * @type {String}
       */
      get extensions() {
        return Object.keys(this._extensions).join();
      }
      /**
       * @type {Boolean}
       */
      get isPaused() {
        return this._paused;
      }
      /**
       * @type {Function}
       */
      /* istanbul ignore next */
      get onclose() {
        return null;
      }
      /**
       * @type {Function}
       */
      /* istanbul ignore next */
      get onerror() {
        return null;
      }
      /**
       * @type {Function}
       */
      /* istanbul ignore next */
      get onopen() {
        return null;
      }
      /**
       * @type {Function}
       */
      /* istanbul ignore next */
      get onmessage() {
        return null;
      }
      /**
       * @type {String}
       */
      get protocol() {
        return this._protocol;
      }
      /**
       * @type {Number}
       */
      get readyState() {
        return this._readyState;
      }
      /**
       * @type {String}
       */
      get url() {
        return this._url;
      }
      /**
       * Set up the socket and the internal resources.
       *
       * @param {Duplex} socket The network socket between the server and client
       * @param {Buffer} head The first packet of the upgraded stream
       * @param {Object} options Options object
       * @param {Boolean} [options.allowSynchronousEvents=false] Specifies whether
       *     any of the `'message'`, `'ping'`, and `'pong'` events can be emitted
       *     multiple times in the same tick
       * @param {Function} [options.generateMask] The function used to generate the
       *     masking key
       * @param {Number} [options.maxBufferedChunks=0] The maximum number of
       *     buffered data chunks
       * @param {Number} [options.maxFragments=0] The maximum number of message
       *     fragments
       * @param {Number} [options.maxPayload=0] The maximum allowed message size
       * @param {Boolean} [options.skipUTF8Validation=false] Specifies whether or
       *     not to skip UTF-8 validation for text and close messages
       * @private
       */
      setSocket(socket, head, options) {
        const receiver = new Receiver({
          allowSynchronousEvents: options.allowSynchronousEvents,
          binaryType: this.binaryType,
          extensions: this._extensions,
          isServer: this._isServer,
          maxBufferedChunks: options.maxBufferedChunks,
          maxFragments: options.maxFragments,
          maxPayload: options.maxPayload,
          skipUTF8Validation: options.skipUTF8Validation
        });
        const sender = new Sender(socket, this._extensions, options.generateMask);
        this._receiver = receiver;
        this._sender = sender;
        this._socket = socket;
        receiver[kWebSocket] = this;
        sender[kWebSocket] = this;
        socket[kWebSocket] = this;
        receiver.on("conclude", receiverOnConclude);
        receiver.on("drain", receiverOnDrain);
        receiver.on("error", receiverOnError);
        receiver.on("message", receiverOnMessage);
        receiver.on("ping", receiverOnPing);
        receiver.on("pong", receiverOnPong);
        sender.onerror = senderOnError;
        if (socket.setTimeout) socket.setTimeout(0);
        if (socket.setNoDelay) socket.setNoDelay();
        if (head.length > 0) socket.unshift(head);
        socket.on("close", socketOnClose);
        socket.on("data", socketOnData);
        socket.on("end", socketOnEnd);
        socket.on("error", socketOnError);
        this._readyState = _WebSocket.OPEN;
        this.emit("open");
      }
      /**
       * Emit the `'close'` event.
       *
       * @private
       */
      emitClose() {
        if (!this._socket) {
          this._readyState = _WebSocket.CLOSED;
          this.emit("close", this._closeCode, this._closeMessage);
          return;
        }
        if (this._extensions[PerMessageDeflate.extensionName]) {
          this._extensions[PerMessageDeflate.extensionName].cleanup();
        }
        this._receiver.removeAllListeners();
        this._readyState = _WebSocket.CLOSED;
        this.emit("close", this._closeCode, this._closeMessage);
      }
      /**
       * Start a closing handshake.
       *
       *          +----------+   +-----------+   +----------+
       *     - - -|ws.close()|-->|close frame|-->|ws.close()|- - -
       *    |     +----------+   +-----------+   +----------+     |
       *          +----------+   +-----------+         |
       * CLOSING  |ws.close()|<--|close frame|<--+-----+       CLOSING
       *          +----------+   +-----------+   |
       *    |           |                        |   +---+        |
       *                +------------------------+-->|fin| - - - -
       *    |         +---+                      |   +---+
       *     - - - - -|fin|<---------------------+
       *              +---+
       *
       * @param {Number} [code] Status code explaining why the connection is closing
       * @param {(String|Buffer)} [data] The reason why the connection is
       *     closing
       * @public
       */
      close(code, data) {
        if (this.readyState === _WebSocket.CLOSED) return;
        if (this.readyState === _WebSocket.CONNECTING) {
          const msg = "WebSocket was closed before the connection was established";
          abortHandshake(this, this._req, msg);
          return;
        }
        if (this.readyState === _WebSocket.CLOSING) {
          if (this._closeFrameSent && (this._closeFrameReceived || this._receiver._writableState.errorEmitted)) {
            this._socket.end();
          }
          return;
        }
        this._sender.close(code, data, !this._isServer, (err) => {
          if (err) return;
          this._closeFrameSent = true;
          if (this._closeFrameReceived || this._receiver._writableState.errorEmitted) {
            this._socket.end();
          }
        });
        this._readyState = _WebSocket.CLOSING;
        setCloseTimer(this);
      }
      /**
       * Pause the socket.
       *
       * @public
       */
      pause() {
        if (this.readyState === _WebSocket.CONNECTING || this.readyState === _WebSocket.CLOSED) {
          return;
        }
        this._paused = true;
        this._socket.pause();
      }
      /**
       * Send a ping.
       *
       * @param {*} [data] The data to send
       * @param {Boolean} [mask] Indicates whether or not to mask `data`
       * @param {Function} [cb] Callback which is executed when the ping is sent
       * @public
       */
      ping(data, mask, cb) {
        if (this.readyState === _WebSocket.CONNECTING) {
          throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
        }
        if (typeof data === "function") {
          cb = data;
          data = mask = void 0;
        } else if (typeof mask === "function") {
          cb = mask;
          mask = void 0;
        }
        if (typeof data === "number") data = data.toString();
        if (this.readyState !== _WebSocket.OPEN) {
          sendAfterClose(this, data, cb);
          return;
        }
        if (mask === void 0) mask = !this._isServer;
        this._sender.ping(data || EMPTY_BUFFER, mask, cb);
      }
      /**
       * Send a pong.
       *
       * @param {*} [data] The data to send
       * @param {Boolean} [mask] Indicates whether or not to mask `data`
       * @param {Function} [cb] Callback which is executed when the pong is sent
       * @public
       */
      pong(data, mask, cb) {
        if (this.readyState === _WebSocket.CONNECTING) {
          throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
        }
        if (typeof data === "function") {
          cb = data;
          data = mask = void 0;
        } else if (typeof mask === "function") {
          cb = mask;
          mask = void 0;
        }
        if (typeof data === "number") data = data.toString();
        if (this.readyState !== _WebSocket.OPEN) {
          sendAfterClose(this, data, cb);
          return;
        }
        if (mask === void 0) mask = !this._isServer;
        this._sender.pong(data || EMPTY_BUFFER, mask, cb);
      }
      /**
       * Resume the socket.
       *
       * @public
       */
      resume() {
        if (this.readyState === _WebSocket.CONNECTING || this.readyState === _WebSocket.CLOSED) {
          return;
        }
        this._paused = false;
        if (!this._receiver._writableState.needDrain) this._socket.resume();
      }
      /**
       * Send a data message.
       *
       * @param {*} data The message to send
       * @param {Object} [options] Options object
       * @param {Boolean} [options.binary] Specifies whether `data` is binary or
       *     text
       * @param {Boolean} [options.compress] Specifies whether or not to compress
       *     `data`
       * @param {Boolean} [options.fin=true] Specifies whether the fragment is the
       *     last one
       * @param {Boolean} [options.mask] Specifies whether or not to mask `data`
       * @param {Function} [cb] Callback which is executed when data is written out
       * @public
       */
      send(data, options, cb) {
        if (this.readyState === _WebSocket.CONNECTING) {
          throw new Error("WebSocket is not open: readyState 0 (CONNECTING)");
        }
        if (typeof options === "function") {
          cb = options;
          options = {};
        }
        if (typeof data === "number") data = data.toString();
        if (this.readyState !== _WebSocket.OPEN) {
          sendAfterClose(this, data, cb);
          return;
        }
        const opts = {
          binary: typeof data !== "string",
          mask: !this._isServer,
          compress: true,
          fin: true,
          ...options
        };
        if (!this._extensions[PerMessageDeflate.extensionName]) {
          opts.compress = false;
        }
        this._sender.send(data || EMPTY_BUFFER, opts, cb);
      }
      /**
       * Forcibly close the connection.
       *
       * @public
       */
      terminate() {
        if (this.readyState === _WebSocket.CLOSED) return;
        if (this.readyState === _WebSocket.CONNECTING) {
          const msg = "WebSocket was closed before the connection was established";
          abortHandshake(this, this._req, msg);
          return;
        }
        if (this._socket) {
          this._readyState = _WebSocket.CLOSING;
          this._socket.destroy();
        }
      }
    };
    Object.defineProperty(WebSocket2, "CONNECTING", {
      enumerable: true,
      value: readyStates.indexOf("CONNECTING")
    });
    Object.defineProperty(WebSocket2.prototype, "CONNECTING", {
      enumerable: true,
      value: readyStates.indexOf("CONNECTING")
    });
    Object.defineProperty(WebSocket2, "OPEN", {
      enumerable: true,
      value: readyStates.indexOf("OPEN")
    });
    Object.defineProperty(WebSocket2.prototype, "OPEN", {
      enumerable: true,
      value: readyStates.indexOf("OPEN")
    });
    Object.defineProperty(WebSocket2, "CLOSING", {
      enumerable: true,
      value: readyStates.indexOf("CLOSING")
    });
    Object.defineProperty(WebSocket2.prototype, "CLOSING", {
      enumerable: true,
      value: readyStates.indexOf("CLOSING")
    });
    Object.defineProperty(WebSocket2, "CLOSED", {
      enumerable: true,
      value: readyStates.indexOf("CLOSED")
    });
    Object.defineProperty(WebSocket2.prototype, "CLOSED", {
      enumerable: true,
      value: readyStates.indexOf("CLOSED")
    });
    [
      "binaryType",
      "bufferedAmount",
      "extensions",
      "isPaused",
      "protocol",
      "readyState",
      "url"
    ].forEach((property) => {
      Object.defineProperty(WebSocket2.prototype, property, { enumerable: true });
    });
    ["open", "error", "close", "message"].forEach((method) => {
      Object.defineProperty(WebSocket2.prototype, `on${method}`, {
        enumerable: true,
        get() {
          for (const listener of this.listeners(method)) {
            if (listener[kForOnEventAttribute]) return listener[kListener];
          }
          return null;
        },
        set(handler) {
          for (const listener of this.listeners(method)) {
            if (listener[kForOnEventAttribute]) {
              this.removeListener(method, listener);
              break;
            }
          }
          if (typeof handler !== "function") return;
          this.addEventListener(method, handler, {
            [kForOnEventAttribute]: true
          });
        }
      });
    });
    WebSocket2.prototype.addEventListener = addEventListener;
    WebSocket2.prototype.removeEventListener = removeEventListener;
    module2.exports = WebSocket2;
    function initAsClient(websocket, address, protocols, options) {
      const opts = {
        allowSynchronousEvents: true,
        autoPong: true,
        closeTimeout: CLOSE_TIMEOUT,
        protocolVersion: protocolVersions[1],
        maxBufferedChunks: 256 * 1024,
        maxFragments: 16 * 1024,
        maxPayload: 100 * 1024 * 1024,
        maxPendingAutoPongs: 60,
        skipUTF8Validation: false,
        perMessageDeflate: true,
        followRedirects: false,
        maxRedirects: 10,
        ...options,
        socketPath: void 0,
        hostname: void 0,
        protocol: void 0,
        protocols: void 0,
        timeout: void 0,
        method: "GET",
        host: void 0,
        path: void 0,
        port: void 0
      };
      if (!protocolVersions.includes(opts.protocolVersion)) {
        throw new RangeError(
          `Unsupported protocol version: ${opts.protocolVersion} (supported versions: ${protocolVersions.join(", ")})`
        );
      }
      let parsedUrl;
      if (address instanceof URL2) {
        parsedUrl = address;
      } else {
        try {
          parsedUrl = new URL2(address);
        } catch {
          throw new SyntaxError(`Invalid URL: ${address}`);
        }
      }
      if (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") {
        parsedUrl = new URL2(parsedUrl);
        parsedUrl.protocol = parsedUrl.protocol === "http:" ? "ws:" : "wss:";
      }
      websocket._url = parsedUrl.href;
      const isSecure = parsedUrl.protocol === "wss:";
      const isIpcUrl = parsedUrl.protocol === "ws+unix:";
      let invalidUrlMessage;
      if (parsedUrl.protocol !== "ws:" && !isSecure && !isIpcUrl) {
        invalidUrlMessage = `The URL's protocol must be one of "ws:", "wss:", "http:", "https:", or "ws+unix:"`;
      } else if (isIpcUrl && !parsedUrl.pathname) {
        invalidUrlMessage = "The URL's pathname is empty";
      } else if (parsedUrl.hash) {
        invalidUrlMessage = "The URL contains a fragment identifier";
      }
      if (invalidUrlMessage) {
        const err = new SyntaxError(invalidUrlMessage);
        if (websocket._redirects === 0) {
          throw err;
        } else {
          emitErrorAndClose(websocket, err);
          return;
        }
      }
      const defaultPort = isSecure ? 443 : 80;
      const key = randomBytes2(16).toString("base64");
      const request = isSecure ? https2.request : http2.request;
      const protocolSet = /* @__PURE__ */ new Set();
      let perMessageDeflate;
      opts.createConnection = opts.createConnection || (isSecure ? tlsConnect : netConnect);
      opts.defaultPort = opts.defaultPort || defaultPort;
      opts.port = parsedUrl.port || defaultPort;
      opts.host = parsedUrl.hostname.startsWith("[") ? parsedUrl.hostname.slice(1, -1) : parsedUrl.hostname;
      opts.headers = {
        ...opts.headers,
        "Sec-WebSocket-Version": opts.protocolVersion,
        "Sec-WebSocket-Key": key,
        Connection: "Upgrade",
        Upgrade: "websocket"
      };
      opts.path = parsedUrl.pathname + parsedUrl.search;
      opts.timeout = opts.handshakeTimeout;
      if (opts.perMessageDeflate) {
        perMessageDeflate = new PerMessageDeflate({
          ...opts.perMessageDeflate,
          isServer: false,
          maxPayload: opts.maxPayload
        });
        opts.headers["Sec-WebSocket-Extensions"] = format({
          [PerMessageDeflate.extensionName]: perMessageDeflate.offer()
        });
      }
      if (protocols.length) {
        for (const protocol of protocols) {
          if (typeof protocol !== "string" || !subprotocolRegex.test(protocol) || protocolSet.has(protocol)) {
            throw new SyntaxError(
              "An invalid or duplicated subprotocol was specified"
            );
          }
          protocolSet.add(protocol);
        }
        opts.headers["Sec-WebSocket-Protocol"] = protocols.join(",");
      }
      if (opts.origin) {
        if (opts.protocolVersion < 13) {
          opts.headers["Sec-WebSocket-Origin"] = opts.origin;
        } else {
          opts.headers.Origin = opts.origin;
        }
      }
      if (parsedUrl.username || parsedUrl.password) {
        const username = querystring.unescape(parsedUrl.username);
        const password = querystring.unescape(parsedUrl.password);
        opts.auth = `${username}:${password}`;
      }
      if (isIpcUrl) {
        const i = opts.path.indexOf(":");
        if (i === -1) {
          opts.socketPath = opts.path;
          opts.path = "";
        } else {
          opts.socketPath = opts.path.slice(0, i);
          opts.path = opts.path.slice(i + 1);
        }
      }
      let req;
      if (opts.followRedirects) {
        if (websocket._redirects === 0) {
          websocket._originalIpc = isIpcUrl;
          websocket._originalSecure = isSecure;
          websocket._originalHostOrSocketPath = isIpcUrl ? opts.socketPath : parsedUrl.host;
          const headers2 = options && options.headers;
          options = { ...options, headers: {} };
          if (headers2) {
            for (const [key2, value] of Object.entries(headers2)) {
              options.headers[key2.toLowerCase()] = value;
            }
          }
        } else if (websocket.listenerCount("redirect") === 0) {
          const isSameHost = isIpcUrl ? websocket._originalIpc ? opts.socketPath === websocket._originalHostOrSocketPath : false : websocket._originalIpc ? false : parsedUrl.host === websocket._originalHostOrSocketPath;
          if (!isSameHost || websocket._originalSecure && !isSecure) {
            delete opts.headers.authorization;
            delete opts.headers.cookie;
            if (!isSameHost) delete opts.headers.host;
            opts.auth = void 0;
          }
        }
        if (opts.auth && !options.headers.authorization) {
          options.headers.authorization = "Basic " + Buffer.from(opts.auth).toString("base64");
        }
        req = websocket._req = request(opts);
        if (websocket._redirects) {
          websocket.emit("redirect", websocket.url, req);
        }
      } else {
        req = websocket._req = request(opts);
      }
      if (opts.timeout) {
        req.on("timeout", () => {
          abortHandshake(websocket, req, "Opening handshake has timed out");
        });
      }
      req.on("error", (err) => {
        if (req === null || req[kAborted]) return;
        req = websocket._req = null;
        emitErrorAndClose(websocket, err);
      });
      req.on("response", (res) => {
        const location = res.headers.location;
        const statusCode = res.statusCode;
        if (location && opts.followRedirects && statusCode >= 300 && statusCode < 400) {
          if (++websocket._redirects > opts.maxRedirects) {
            abortHandshake(websocket, req, "Maximum redirects exceeded");
            return;
          }
          req.abort();
          let addr;
          try {
            addr = new URL2(location, address);
          } catch (e) {
            const err = new SyntaxError(`Invalid URL: ${location}`);
            emitErrorAndClose(websocket, err);
            return;
          }
          initAsClient(websocket, addr, protocols, options);
        } else if (!websocket.emit("unexpected-response", req, res)) {
          abortHandshake(
            websocket,
            req,
            `Unexpected server response: ${res.statusCode}`
          );
        }
      });
      req.on("upgrade", (res, socket, head) => {
        websocket.emit("upgrade", res);
        if (websocket.readyState !== WebSocket2.CONNECTING) return;
        req = websocket._req = null;
        const upgrade = res.headers.upgrade;
        if (upgrade === void 0 || upgrade.toLowerCase() !== "websocket") {
          abortHandshake(websocket, socket, "Invalid Upgrade header");
          return;
        }
        const digest = createHash2("sha1").update(key + GUID).digest("base64");
        if (res.headers["sec-websocket-accept"] !== digest) {
          abortHandshake(websocket, socket, "Invalid Sec-WebSocket-Accept header");
          return;
        }
        const serverProt = res.headers["sec-websocket-protocol"];
        let protError;
        if (serverProt !== void 0) {
          if (!protocolSet.size) {
            protError = "Server sent a subprotocol but none was requested";
          } else if (!protocolSet.has(serverProt)) {
            protError = "Server sent an invalid subprotocol";
          }
        } else if (protocolSet.size) {
          protError = "Server sent no subprotocol";
        }
        if (protError) {
          abortHandshake(websocket, socket, protError);
          return;
        }
        if (serverProt) websocket._protocol = serverProt;
        const secWebSocketExtensions = res.headers["sec-websocket-extensions"];
        if (secWebSocketExtensions !== void 0) {
          if (!perMessageDeflate) {
            const message = "Server sent a Sec-WebSocket-Extensions header but no extension was requested";
            abortHandshake(websocket, socket, message);
            return;
          }
          let extensions;
          try {
            extensions = parse(secWebSocketExtensions);
          } catch (err) {
            const message = "Invalid Sec-WebSocket-Extensions header";
            abortHandshake(websocket, socket, message);
            return;
          }
          const extensionNames = Object.keys(extensions);
          if (extensionNames.length !== 1 || extensionNames[0] !== PerMessageDeflate.extensionName) {
            const message = "Server indicated an extension that was not requested";
            abortHandshake(websocket, socket, message);
            return;
          }
          try {
            perMessageDeflate.accept(extensions[PerMessageDeflate.extensionName]);
          } catch (err) {
            const message = "Invalid Sec-WebSocket-Extensions header";
            abortHandshake(websocket, socket, message);
            return;
          }
          websocket._extensions[PerMessageDeflate.extensionName] = perMessageDeflate;
        }
        websocket.setSocket(socket, head, {
          allowSynchronousEvents: opts.allowSynchronousEvents,
          generateMask: opts.generateMask,
          maxBufferedChunks: opts.maxBufferedChunks,
          maxFragments: opts.maxFragments,
          maxPayload: opts.maxPayload,
          skipUTF8Validation: opts.skipUTF8Validation
        });
      });
      if (opts.finishRequest) {
        opts.finishRequest(req, websocket);
      } else {
        req.end();
      }
      return opts;
    }
    function emitErrorAndClose(websocket, err) {
      websocket._readyState = WebSocket2.CLOSING;
      websocket._errorEmitted = true;
      websocket.emit("error", err);
      websocket.emitClose();
    }
    function netConnect(options) {
      options.path = options.socketPath;
      return net.connect(options);
    }
    function tlsConnect(options) {
      options.path = void 0;
      if (!options.servername && options.servername !== "") {
        options.servername = net.isIP(options.host) ? "" : options.host;
      }
      return tls2.connect(options);
    }
    function abortHandshake(websocket, stream, message) {
      websocket._readyState = WebSocket2.CLOSING;
      const err = new Error(message);
      Error.captureStackTrace(err, abortHandshake);
      if (stream.setHeader) {
        stream[kAborted] = true;
        stream.abort();
        if (stream.socket && !stream.socket.destroyed) {
          stream.socket.destroy();
        }
        process.nextTick(emitErrorAndClose, websocket, err);
      } else {
        stream.destroy(err);
        stream.once("error", websocket.emit.bind(websocket, "error"));
        stream.once("close", websocket.emitClose.bind(websocket));
      }
    }
    function sendAfterClose(websocket, data, cb) {
      if (data) {
        const length = isBlob(data) ? data.size : toBuffer(data).length;
        if (websocket._socket) websocket._sender._bufferedBytes += length;
        else websocket._bufferedAmount += length;
      }
      if (cb) {
        const err = new Error(
          `WebSocket is not open: readyState ${websocket.readyState} (${readyStates[websocket.readyState]})`
        );
        process.nextTick(cb, err);
      }
    }
    function receiverOnConclude(code, reason) {
      const websocket = this[kWebSocket];
      websocket._closeFrameReceived = true;
      websocket._closeCode = code;
      if (reason.length === 0) {
        websocket._closeMessage = EMPTY_BUFFER;
      } else {
        websocket._closeMessage = Buffer.allocUnsafeSlow(reason.length);
        websocket._closeMessage.set(reason);
      }
      if (websocket._socket[kWebSocket] === void 0) return;
      websocket._socket.removeListener("data", socketOnData);
      process.nextTick(resume, websocket._socket);
      if (code === 1005) websocket.close();
      else websocket.close(code, reason);
    }
    function receiverOnDrain() {
      const websocket = this[kWebSocket];
      if (!websocket.isPaused) websocket._socket.resume();
    }
    function receiverOnError(err) {
      const websocket = this[kWebSocket];
      if (websocket._socket[kWebSocket] !== void 0) {
        websocket._socket.removeListener("data", socketOnData);
        process.nextTick(resume, websocket._socket);
        websocket.close(err[kStatusCode]);
      }
      if (!websocket._errorEmitted) {
        websocket._errorEmitted = true;
        websocket.emit("error", err);
      }
    }
    function receiverOnFinish() {
      this[kWebSocket].emitClose();
    }
    function receiverOnMessage(data, isBinary) {
      this[kWebSocket].emit("message", data, isBinary);
    }
    function receiverOnPing(data) {
      const websocket = this[kWebSocket];
      if (websocket._autoPong && websocket.readyState === WebSocket2.OPEN) {
        if (websocket._maxPendingAutoPongs > 0 && websocket._pendingAutoPongs >= websocket._maxPendingAutoPongs) {
          websocket.terminate();
        } else {
          websocket._pendingAutoPongs++;
          websocket.pong(data, !this._isServer, websocket._autoPongComplete);
        }
      }
      websocket.emit("ping", data);
    }
    function autoPongComplete(websocket) {
      websocket._pendingAutoPongs--;
    }
    function receiverOnPong(data) {
      this[kWebSocket].emit("pong", data);
    }
    function resume(stream) {
      stream.resume();
    }
    function senderOnError(err) {
      const websocket = this[kWebSocket];
      if (websocket.readyState === WebSocket2.CLOSED) return;
      if (websocket.readyState === WebSocket2.OPEN) {
        websocket._readyState = WebSocket2.CLOSING;
        setCloseTimer(websocket);
      }
      this._socket.end();
      if (!websocket._errorEmitted) {
        websocket._errorEmitted = true;
        websocket.emit("error", err);
      }
    }
    function setCloseTimer(websocket) {
      websocket._closeTimer = setTimeout(
        websocket._socket.destroy.bind(websocket._socket),
        websocket._closeTimeout
      );
    }
    function socketOnClose() {
      const websocket = this[kWebSocket];
      this.removeListener("close", socketOnClose);
      this.removeListener("data", socketOnData);
      this.removeListener("end", socketOnEnd);
      websocket._readyState = WebSocket2.CLOSING;
      if (!this._readableState.endEmitted && !websocket._closeFrameReceived && !websocket._receiver._writableState.errorEmitted && this._readableState.length !== 0) {
        const chunk = this.read(this._readableState.length);
        websocket._receiver.write(chunk);
      }
      websocket._receiver.end();
      this[kWebSocket] = void 0;
      clearTimeout(websocket._closeTimer);
      if (websocket._receiver._writableState.finished || websocket._receiver._writableState.errorEmitted) {
        websocket.emitClose();
      } else {
        websocket._receiver.on("error", receiverOnFinish);
        websocket._receiver.on("finish", receiverOnFinish);
      }
    }
    function socketOnData(chunk) {
      if (!this[kWebSocket]._receiver.write(chunk)) {
        this.pause();
      }
    }
    function socketOnEnd() {
      const websocket = this[kWebSocket];
      websocket._readyState = WebSocket2.CLOSING;
      websocket._receiver.end();
      this.end();
    }
    function socketOnError() {
      const websocket = this[kWebSocket];
      this.removeListener("error", socketOnError);
      this.on("error", NOOP);
      if (websocket) {
        websocket._readyState = WebSocket2.CLOSING;
        this.destroy();
      }
    }
  }
});

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/stream.js
var require_stream = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/stream.js"(exports2, module2) {
    "use strict";
    var WebSocket2 = require_websocket();
    var { Duplex } = require("stream");
    function emitClose(stream) {
      stream.emit("close");
    }
    function duplexOnEnd() {
      if (!this.destroyed && this._writableState.finished) {
        this.destroy();
      }
    }
    function duplexOnError(err) {
      this.removeListener("error", duplexOnError);
      this.destroy();
      if (this.listenerCount("error") === 0) {
        this.emit("error", err);
      }
    }
    function createWebSocketStream(ws, options) {
      let terminateOnDestroy = true;
      const duplex = new Duplex({
        ...options,
        autoDestroy: false,
        emitClose: false,
        objectMode: false,
        writableObjectMode: false
      });
      ws.on("message", function message(msg, isBinary) {
        const data = !isBinary && duplex._readableState.objectMode ? msg.toString() : msg;
        if (!duplex.push(data)) ws.pause();
      });
      ws.once("error", function error(err) {
        if (duplex.destroyed) return;
        terminateOnDestroy = false;
        duplex.destroy(err);
      });
      ws.once("close", function close() {
        if (duplex.destroyed) return;
        duplex.push(null);
      });
      duplex._destroy = function(err, callback) {
        if (ws.readyState === ws.CLOSED) {
          callback(err);
          process.nextTick(emitClose, duplex);
          return;
        }
        let called = false;
        ws.once("error", function error(err2) {
          called = true;
          callback(err2);
        });
        ws.once("close", function close() {
          if (!called) callback(err);
          process.nextTick(emitClose, duplex);
        });
        if (terminateOnDestroy) ws.terminate();
      };
      duplex._final = function(callback) {
        if (ws.readyState === ws.CONNECTING) {
          ws.once("open", function open() {
            duplex._final(callback);
          });
          return;
        }
        if (ws._socket === null) return;
        if (ws._socket._writableState.finished) {
          callback();
          if (duplex._readableState.endEmitted) duplex.destroy();
        } else {
          ws._socket.once("finish", function finish() {
            callback();
          });
          ws.close();
        }
      };
      duplex._read = function() {
        if (ws.isPaused) ws.resume();
      };
      duplex._write = function(chunk, encoding, callback) {
        if (ws.readyState === ws.CONNECTING) {
          ws.once("open", function open() {
            duplex._write(chunk, encoding, callback);
          });
          return;
        }
        ws.send(chunk, callback);
      };
      duplex.on("end", duplexOnEnd);
      duplex.on("error", duplexOnError);
      return duplex;
    }
    module2.exports = createWebSocketStream;
  }
});

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/subprotocol.js
var require_subprotocol = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/subprotocol.js"(exports2, module2) {
    "use strict";
    var { tokenChars } = require_validation();
    function parse(header) {
      const protocols = /* @__PURE__ */ new Set();
      let start = -1;
      let end = -1;
      let i = 0;
      for (i; i < header.length; i++) {
        const code = header.charCodeAt(i);
        if (end === -1 && tokenChars[code] === 1) {
          if (start === -1) start = i;
        } else if (i !== 0 && (code === 32 || code === 9)) {
          if (end === -1 && start !== -1) end = i;
        } else if (code === 44) {
          if (start === -1) {
            throw new SyntaxError(`Unexpected character at index ${i}`);
          }
          if (end === -1) end = i;
          const protocol2 = header.slice(start, end);
          if (protocols.has(protocol2)) {
            throw new SyntaxError(`The "${protocol2}" subprotocol is duplicated`);
          }
          protocols.add(protocol2);
          start = end = -1;
        } else {
          throw new SyntaxError(`Unexpected character at index ${i}`);
        }
      }
      if (start === -1 || end !== -1) {
        throw new SyntaxError("Unexpected end of input");
      }
      const protocol = header.slice(start, i);
      if (protocols.has(protocol)) {
        throw new SyntaxError(`The "${protocol}" subprotocol is duplicated`);
      }
      protocols.add(protocol);
      return protocols;
    }
    module2.exports = { parse };
  }
});

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/websocket-server.js
var require_websocket_server = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/lib/websocket-server.js"(exports2, module2) {
    "use strict";
    var EventEmitter = require("events");
    var http2 = require("http");
    var { Duplex } = require("stream");
    var { createHash: createHash2 } = require("crypto");
    var extension = require_extension();
    var PerMessageDeflate = require_permessage_deflate();
    var subprotocol = require_subprotocol();
    var WebSocket2 = require_websocket();
    var { CLOSE_TIMEOUT, GUID, kWebSocket } = require_constants();
    var keyRegex = /^[+/0-9A-Za-z]{22}==$/;
    var RUNNING = 0;
    var CLOSING = 1;
    var CLOSED = 2;
    var WebSocketServer2 = class extends EventEmitter {
      /**
       * Create a `WebSocketServer` instance.
       *
       * @param {Object} options Configuration options
       * @param {Boolean} [options.allowSynchronousEvents=true] Specifies whether
       *     any of the `'message'`, `'ping'`, and `'pong'` events can be emitted
       *     multiple times in the same tick
       * @param {Boolean} [options.autoPong=true] Specifies whether or not to
       *     automatically send a pong in response to a ping
       * @param {Number} [options.backlog=511] The maximum length of the queue of
       *     pending connections
       * @param {Boolean} [options.clientTracking=true] Specifies whether or not to
       *     track clients
       * @param {Number} [options.closeTimeout=30000] Duration in milliseconds to
       *     wait for the closing handshake to finish after `websocket.close()` is
       *     called
       * @param {Function} [options.handleProtocols] A hook to handle protocols
       * @param {String} [options.host] The hostname where to bind the server
       * @param {Number} [options.maxBufferedChunks=262144] The maximum number of
       *     buffered data chunks
       * @param {Number} [options.maxFragments=16384] The maximum number of message
       *     fragments
       * @param {Number} [options.maxPayload=104857600] The maximum allowed message
       *     size
       * @param {Number} [options.maxPendingAutoPongs=60] The maximum number of
       *     pending automatic pongs
       * @param {Boolean} [options.noServer=false] Enable no server mode
       * @param {String} [options.path] Accept only connections matching this path
       * @param {(Boolean|Object)} [options.perMessageDeflate=false] Enable/disable
       *     permessage-deflate
       * @param {Number} [options.port] The port where to bind the server
       * @param {(http.Server|https.Server)} [options.server] A pre-created HTTP/S
       *     server to use
       * @param {Boolean} [options.skipUTF8Validation=false] Specifies whether or
       *     not to skip UTF-8 validation for text and close messages
       * @param {Function} [options.verifyClient] A hook to reject connections
       * @param {Function} [options.WebSocket=WebSocket] Specifies the `WebSocket`
       *     class to use. It must be the `WebSocket` class or class that extends it
       * @param {Function} [callback] A listener for the `listening` event
       */
      constructor(options, callback) {
        super();
        options = {
          allowSynchronousEvents: true,
          autoPong: true,
          maxBufferedChunks: 256 * 1024,
          maxFragments: 16 * 1024,
          maxPayload: 100 * 1024 * 1024,
          maxPendingAutoPongs: 60,
          skipUTF8Validation: false,
          perMessageDeflate: false,
          handleProtocols: null,
          clientTracking: true,
          closeTimeout: CLOSE_TIMEOUT,
          verifyClient: null,
          noServer: false,
          backlog: null,
          // use default (511 as implemented in net.js)
          server: null,
          host: null,
          path: null,
          port: null,
          WebSocket: WebSocket2,
          ...options
        };
        if (options.port == null && !options.server && !options.noServer || options.port != null && (options.server || options.noServer) || options.server && options.noServer) {
          throw new TypeError(
            'One and only one of the "port", "server", or "noServer" options must be specified'
          );
        }
        if (options.port != null) {
          this._server = http2.createServer((req, res) => {
            const body = http2.STATUS_CODES[426];
            res.writeHead(426, {
              "Content-Length": body.length,
              "Content-Type": "text/plain"
            });
            res.end(body);
          });
          this._server.listen(
            options.port,
            options.host,
            options.backlog,
            callback
          );
        } else if (options.server) {
          this._server = options.server;
        }
        if (this._server) {
          const emitConnection = this.emit.bind(this, "connection");
          this._removeListeners = addListeners(this._server, {
            listening: this.emit.bind(this, "listening"),
            error: this.emit.bind(this, "error"),
            upgrade: (req, socket, head) => {
              this.handleUpgrade(req, socket, head, emitConnection);
            }
          });
        }
        if (options.perMessageDeflate === true) options.perMessageDeflate = {};
        if (options.clientTracking) {
          this.clients = /* @__PURE__ */ new Set();
          this._shouldEmitClose = false;
        }
        this.options = options;
        this._state = RUNNING;
      }
      /**
       * Returns the bound address, the address family name, and port of the server
       * as reported by the operating system if listening on an IP socket.
       * If the server is listening on a pipe or UNIX domain socket, the name is
       * returned as a string.
       *
       * @return {(Object|String|null)} The address of the server
       * @public
       */
      address() {
        if (this.options.noServer) {
          throw new Error('The server is operating in "noServer" mode');
        }
        if (!this._server) return null;
        return this._server.address();
      }
      /**
       * Stop the server from accepting new connections and emit the `'close'` event
       * when all existing connections are closed.
       *
       * @param {Function} [cb] A one-time listener for the `'close'` event
       * @public
       */
      close(cb) {
        if (this._state === CLOSED) {
          if (cb) {
            this.once("close", () => {
              cb(new Error("The server is not running"));
            });
          }
          process.nextTick(emitClose, this);
          return;
        }
        if (cb) this.once("close", cb);
        if (this._state === CLOSING) return;
        this._state = CLOSING;
        if (this.options.noServer || this.options.server) {
          if (this._server) {
            this._removeListeners();
            this._removeListeners = this._server = null;
          }
          if (this.clients) {
            if (!this.clients.size) {
              process.nextTick(emitClose, this);
            } else {
              this._shouldEmitClose = true;
            }
          } else {
            process.nextTick(emitClose, this);
          }
        } else {
          const server = this._server;
          this._removeListeners();
          this._removeListeners = this._server = null;
          server.close(() => {
            emitClose(this);
          });
        }
      }
      /**
       * See if a given request should be handled by this server instance.
       *
       * @param {http.IncomingMessage} req Request object to inspect
       * @return {Boolean} `true` if the request is valid, else `false`
       * @public
       */
      shouldHandle(req) {
        if (this.options.path) {
          const index = req.url.indexOf("?");
          const pathname = index !== -1 ? req.url.slice(0, index) : req.url;
          if (pathname !== this.options.path) return false;
        }
        return true;
      }
      /**
       * Handle a HTTP Upgrade request.
       *
       * @param {http.IncomingMessage} req The request object
       * @param {Duplex} socket The network socket between the server and client
       * @param {Buffer} head The first packet of the upgraded stream
       * @param {Function} cb Callback
       * @public
       */
      handleUpgrade(req, socket, head, cb) {
        socket.on("error", socketOnError);
        const key = req.headers["sec-websocket-key"];
        const upgrade = req.headers.upgrade;
        const version = +req.headers["sec-websocket-version"];
        if (req.method !== "GET") {
          const message = "Invalid HTTP method";
          abortHandshakeOrEmitwsClientError(this, req, socket, 405, message);
          return;
        }
        if (upgrade === void 0 || upgrade.toLowerCase() !== "websocket") {
          const message = "Invalid Upgrade header";
          abortHandshakeOrEmitwsClientError(this, req, socket, 400, message);
          return;
        }
        if (key === void 0 || !keyRegex.test(key)) {
          const message = "Missing or invalid Sec-WebSocket-Key header";
          abortHandshakeOrEmitwsClientError(this, req, socket, 400, message);
          return;
        }
        if (version !== 13 && version !== 8) {
          const message = "Missing or invalid Sec-WebSocket-Version header";
          abortHandshakeOrEmitwsClientError(this, req, socket, 400, message, {
            "Sec-WebSocket-Version": "13, 8"
          });
          return;
        }
        if (!this.shouldHandle(req)) {
          abortHandshake(socket, 400);
          return;
        }
        const secWebSocketProtocol = req.headers["sec-websocket-protocol"];
        let protocols = /* @__PURE__ */ new Set();
        if (secWebSocketProtocol !== void 0) {
          try {
            protocols = subprotocol.parse(secWebSocketProtocol);
          } catch (err) {
            const message = "Invalid Sec-WebSocket-Protocol header";
            abortHandshakeOrEmitwsClientError(this, req, socket, 400, message);
            return;
          }
        }
        const secWebSocketExtensions = req.headers["sec-websocket-extensions"];
        const extensions = {};
        if (this.options.perMessageDeflate && secWebSocketExtensions !== void 0) {
          const perMessageDeflate = new PerMessageDeflate({
            ...this.options.perMessageDeflate,
            isServer: true,
            maxPayload: this.options.maxPayload
          });
          try {
            const offers = extension.parse(secWebSocketExtensions);
            if (offers[PerMessageDeflate.extensionName]) {
              perMessageDeflate.accept(offers[PerMessageDeflate.extensionName]);
              extensions[PerMessageDeflate.extensionName] = perMessageDeflate;
            }
          } catch (err) {
            const message = "Invalid or unacceptable Sec-WebSocket-Extensions header";
            abortHandshakeOrEmitwsClientError(this, req, socket, 400, message);
            return;
          }
        }
        if (this.options.verifyClient) {
          const info = {
            origin: req.headers[`${version === 8 ? "sec-websocket-origin" : "origin"}`],
            secure: !!(req.socket.authorized || req.socket.encrypted),
            req
          };
          if (this.options.verifyClient.length === 2) {
            this.options.verifyClient(info, (verified, code, message, headers2) => {
              if (!verified) {
                return abortHandshake(socket, code || 401, message, headers2);
              }
              this.completeUpgrade(
                extensions,
                key,
                protocols,
                req,
                socket,
                head,
                cb
              );
            });
            return;
          }
          if (!this.options.verifyClient(info)) return abortHandshake(socket, 401);
        }
        this.completeUpgrade(extensions, key, protocols, req, socket, head, cb);
      }
      /**
       * Upgrade the connection to WebSocket.
       *
       * @param {Object} extensions The accepted extensions
       * @param {String} key The value of the `Sec-WebSocket-Key` header
       * @param {Set} protocols The subprotocols
       * @param {http.IncomingMessage} req The request object
       * @param {Duplex} socket The network socket between the server and client
       * @param {Buffer} head The first packet of the upgraded stream
       * @param {Function} cb Callback
       * @throws {Error} If called more than once with the same socket
       * @private
       */
      completeUpgrade(extensions, key, protocols, req, socket, head, cb) {
        if (!socket.readable || !socket.writable) return socket.destroy();
        if (socket[kWebSocket]) {
          throw new Error(
            "server.handleUpgrade() was called more than once with the same socket, possibly due to a misconfiguration"
          );
        }
        if (this._state > RUNNING) return abortHandshake(socket, 503);
        const digest = createHash2("sha1").update(key + GUID).digest("base64");
        const headers2 = [
          "HTTP/1.1 101 Switching Protocols",
          "Upgrade: websocket",
          "Connection: Upgrade",
          `Sec-WebSocket-Accept: ${digest}`
        ];
        const ws = new this.options.WebSocket(null, void 0, this.options);
        if (protocols.size) {
          const protocol = this.options.handleProtocols ? this.options.handleProtocols(protocols, req) : protocols.values().next().value;
          if (protocol) {
            headers2.push(`Sec-WebSocket-Protocol: ${protocol}`);
            ws._protocol = protocol;
          }
        }
        if (extensions[PerMessageDeflate.extensionName]) {
          const params = extensions[PerMessageDeflate.extensionName].params;
          const value = extension.format({
            [PerMessageDeflate.extensionName]: [params]
          });
          headers2.push(`Sec-WebSocket-Extensions: ${value}`);
          ws._extensions = extensions;
        }
        this.emit("headers", headers2, req);
        socket.write(headers2.concat("\r\n").join("\r\n"));
        socket.removeListener("error", socketOnError);
        ws.setSocket(socket, head, {
          allowSynchronousEvents: this.options.allowSynchronousEvents,
          maxBufferedChunks: this.options.maxBufferedChunks,
          maxFragments: this.options.maxFragments,
          maxPayload: this.options.maxPayload,
          skipUTF8Validation: this.options.skipUTF8Validation
        });
        if (this.clients) {
          this.clients.add(ws);
          ws.on("close", () => {
            this.clients.delete(ws);
            if (this._shouldEmitClose && !this.clients.size) {
              process.nextTick(emitClose, this);
            }
          });
        }
        cb(ws, req);
      }
    };
    module2.exports = WebSocketServer2;
    function addListeners(server, map) {
      for (const event of Object.keys(map)) server.on(event, map[event]);
      return function removeListeners() {
        for (const event of Object.keys(map)) {
          server.removeListener(event, map[event]);
        }
      };
    }
    function emitClose(server) {
      server._state = CLOSED;
      server.emit("close");
    }
    function socketOnError() {
      this.destroy();
    }
    function abortHandshake(socket, code, message, headers2) {
      message = message || http2.STATUS_CODES[code];
      headers2 = {
        Connection: "close",
        "Content-Type": "text/html",
        "Content-Length": Buffer.byteLength(message),
        ...headers2
      };
      socket.once("finish", socket.destroy);
      socket.end(
        `HTTP/1.1 ${code} ${http2.STATUS_CODES[code]}\r
` + Object.keys(headers2).map((h) => `${h}: ${headers2[h]}`).join("\r\n") + "\r\n\r\n" + message
      );
    }
    function abortHandshakeOrEmitwsClientError(server, req, socket, code, message, headers2) {
      if (server.listenerCount("wsClientError")) {
        const err = new Error(message);
        Error.captureStackTrace(err, abortHandshakeOrEmitwsClientError);
        server.emit("wsClientError", err, socket, req);
      } else {
        abortHandshake(socket, code, message, headers2);
      }
    }
  }
});

// ../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/index.js
var require_ws = __commonJS({
  "../../node_modules/.pnpm/ws@8.23.0/node_modules/ws/index.js"(exports2, module2) {
    "use strict";
    var createWebSocketStream = require_stream();
    var extension = require_extension();
    var PerMessageDeflate = require_permessage_deflate();
    var Receiver = require_receiver();
    var Sender = require_sender();
    var subprotocol = require_subprotocol();
    var WebSocket2 = require_websocket();
    var WebSocketServer2 = require_websocket_server();
    WebSocket2.createWebSocketStream = createWebSocketStream;
    WebSocket2.extension = extension;
    WebSocket2.PerMessageDeflate = PerMessageDeflate;
    WebSocket2.Receiver = Receiver;
    WebSocket2.Sender = Sender;
    WebSocket2.Server = WebSocketServer2;
    WebSocket2.subprotocol = subprotocol;
    WebSocket2.WebSocket = WebSocket2;
    WebSocket2.WebSocketServer = WebSocketServer2;
    module2.exports = WebSocket2;
  }
});

// pilot/direct-invite.cjs
var require_direct_invite = __commonJS({
  "pilot/direct-invite.cjs"(exports2, module2) {
    "use strict";
    var { isIP: isIP2 } = require("node:net");
    var { networkInterfaces } = require("node:os");
    var maxEndpoints = 8;
    var maxLength = 4096;
    function fail() {
      throw new Error("Convite direto inv\xE1lido. Copie o convite completo novamente.");
    }
    function literal(host) {
      if (typeof host === "string" && isIP2(host) === 6 && new URL("http://[" + host + "]/").hostname === "[::]") return false;
      return typeof host === "string" && host.length <= 45 && !host.includes("%") && isIP2(host) && !["0.0.0.0", "::"].includes(host);
    }
    function endpoint(host, port) {
      if (!literal(host) || !Number.isInteger(port) || port < 1 || port > 65535) fail();
      return { host, port };
    }
    function parseAddress2(address, port) {
      if (typeof address !== "string" || address.length > 64) fail();
      const value = address.trim();
      if (literal(value)) return endpoint(value, port);
      const match = /^\[([0-9a-f:.]+)\](?::([1-9]\d{0,4}))?$/i.exec(value) ?? /^([0-9.]+):([1-9]\d{0,4})$/.exec(value);
      if (!match) throw new Error("Informe um endere\xE7o IP v\xE1lido, opcionalmente com a porta.");
      return endpoint(match[1], match[2] ? Number(match[2]) : port);
    }
    function getEndpoints2({ host, port, advertisedHosts, address }) {
      let hosts = advertisedHosts ?? (literal(host) ? [host] : Object.values(networkInterfaces()).flat().filter((n) => n && !n.internal && !n.scopeid && literal(n.address) && !(host === "0.0.0.0" && n.family === "IPv6")).map((n) => n.address));
      if (!hosts.length) hosts = ["127.0.0.1"];
      const found = address ? [parseAddress2(address, port)] : [];
      for (const value of hosts) {
        const next = endpoint(value, port);
        if (!found.some((e) => e.host === next.host && e.port === next.port)) found.push(next);
        if (found.length >= maxEndpoints) break;
      }
      return found;
    }
    function validate(value, { allowExpired = false } = {}) {
      if (!value || value.v !== 1 || typeof value.fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(value.fingerprint) || typeof value.roomId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value.roomId) || typeof value.code !== "string" || !/^[A-HJ-NP-Z2-9]{8}$/.test(value.code) || typeof value.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(value.token) || !Number.isSafeInteger(value.expiresAt) || !Array.isArray(value.endpoints) || value.endpoints.length < 1 || value.endpoints.length > maxEndpoints) fail();
      if (!allowExpired && value.expiresAt <= Date.now()) throw new Error("O convite expirou. Pe\xE7a um novo convite a quem criou a sala.");
      const endpoints = value.endpoints.map((e) => endpoint(e?.host, e?.port));
      const { v, fingerprint, roomId, code, token, expiresAt } = value;
      return { v, fingerprint, endpoints, roomId, code, token, expiresAt };
    }
    function encodeInvite2(value, options) {
      return "OLEAF1." + Buffer.from(JSON.stringify(validate(value, options))).toString("base64url");
    }
    function decodeInvite2(text, options) {
      if (typeof text !== "string" || text.length > maxLength || !/^OLEAF1\.[A-Za-z0-9_-]+$/.test(text)) fail();
      const bytes = Buffer.from(text.slice(7), "base64url");
      if (bytes.toString("base64url") !== text.slice(7)) fail();
      let parsed;
      try {
        parsed = JSON.parse(bytes.toString("utf8"));
      } catch {
        fail();
      }
      return validate(parsed, options);
    }
    module2.exports = { encodeInvite: encodeInvite2, decodeInvite: decodeInvite2, getEndpoints: getEndpoints2, parseAddress: parseAddress2 };
  }
});

// pilot/succession.cjs
var require_succession = __commonJS({
  "pilot/succession.cjs"(exports2, module2) {
    "use strict";
    var { createHash: createHash2 } = require("node:crypto");
    var { decodeInvite: decodeInvite2 } = require_direct_invite();
    var hash = (value) => createHash2("sha256").update(value).digest("hex");
    var uuid = (value) => typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
    var sha = (value) => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
    var token = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
    var sameGrant = (a, b) => !!a && !!b && ["roomId", "code", "expiresAt", "token"].every((key) => a[key] === b[key]);
    function check(value) {
      if (!value) throw new Error("O checkpoint da sala \xE9 inv\xE1lido ou est\xE1 desatualizado.");
    }
    function stateId({ v, roomId, term, coordinatorId, ownerTokenHash, room, grant, members, authority: authority2 }) {
      const core = { v, roomId, term, coordinatorId, ownerTokenHash, room, grant, members, ...authority2 ? { authority: authority2 } : {} };
      return hash(JSON.stringify(core, (_key, value) => {
        if (!value || typeof value !== "object" || Array.isArray(value)) return value;
        return Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));
      }));
    }
    function validCandidate(invitation, grant, durable = false) {
      try {
        return sameGrant(decodeInvite2(invitation, { allowExpired: durable }), grant);
      } catch {
        return false;
      }
    }
    function checkState(state, proof, { durable = false } = {}) {
      check(state?.v === 1 && uuid(state.roomId) && uuid(state.coordinatorId) && sha(state.ownerTokenHash) && Number.isSafeInteger(state.term) && state.term >= 1 && state.term < Number.MAX_SAFE_INTEGER && Number.isSafeInteger(state.revision) && state.revision >= 0 && token(proof));
      const { room, grant, members, candidates } = state;
      check(room?.id === state.roomId && uuid(room.ownerId) && room.members === void 0 && grant?.roomId === state.roomId && grant.code === room.code && typeof room.code === "string" && /^[A-HJ-NP-Z2-9]{8}$/.test(room.code) && token(grant.token) && Number.isSafeInteger(grant.expiresAt) && (durable || grant.expiresAt > Date.now()) && grant.expiresAt <= Date.now() + 864e5 + 3e5 && Array.isArray(members) && members.length > 0 && members.length <= 32 && Array.isArray(candidates) && candidates.length <= members.length);
      check(Buffer.byteLength(JSON.stringify(state)) <= 127 * 1024 && state.stateId === stateId(state));
      const hashes = /* @__PURE__ */ new Set(), ids = /* @__PURE__ */ new Set();
      for (const m of members) {
        check(uuid(m?.identity?.id) && uuid(m.connectionId) && sha(m.tokenHash) && !ids.has(m.identity.id) && !hashes.has(m.tokenHash) && m.media && typeof m.media === "object" && (m.identity.id === room.ownerId ? m.tokenHash === state.ownerTokenHash : m.tokenHash !== state.ownerTokenHash));
        hashes.add(m.tokenHash);
        ids.add(m.identity.id);
      }
      check(ids.has(state.coordinatorId));
      for (const c of candidates) check(ids.has(c?.peerId) && c.peerId !== state.coordinatorId && validCandidate(c.invitation, grant, durable));
      const self = members.find((m) => m.tokenHash === hash(proof));
      check(self && (durable || self.identity.id !== state.coordinatorId));
      return self;
    }
    module2.exports = { hash, token, stateId, sameGrant, checkState, validCandidate, check };
  }
});

// pilot/room-authority.cjs
var require_room_authority = __commonJS({
  "pilot/room-authority.cjs"(exports2, module2) {
    "use strict";
    var { createHash: createHash2, generateKeyPairSync, createPrivateKey, createPublicKey, sign, verify } = require("node:crypto");
    function canonical(v) {
      if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
      if (v && typeof v === "object") return "{" + Object.keys(v).sort().filter((k) => v[k] !== void 0).map((k) => JSON.stringify(k) + ":" + canonical(v[k])).join(",") + "}";
      return JSON.stringify(v);
    }
    function createKey() {
      return generateKeyPairSync("ed25519").privateKey.export({ format: "pem", type: "pkcs8" });
    }
    function memberKey(proof) {
      const seed = createHash2("sha256").update("oleaf-member-transport-v1:" + proof).digest();
      return createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed]), format: "der", type: "pkcs8" }).export({ format: "pem", type: "pkcs8" });
    }
    function memberPublic(proof) {
      return createPublicKey(memberKey(proof)).export({ format: "der", type: "spki" }).toString("base64url");
    }
    function seal(value, key) {
      const privateKey = createPrivateKey(key), publicKey = createPublicKey(privateKey).export({ format: "der", type: "spki" }).toString("base64url");
      return { ...value, publicKey, signature: sign(null, Buffer.from(canonical({ ...value, publicKey })), privateKey).toString("base64url") };
    }
    function valid(value, publicKey) {
      try {
        if (!value || value.publicKey !== publicKey || typeof value.signature !== "string" || value.signature.length !== 86) return false;
        const { signature, ...payload } = value;
        return verify(null, Buffer.from(canonical(payload)), createPublicKey({ key: Buffer.from(publicKey, "base64url"), format: "der", type: "spki" }), Buffer.from(signature, "base64url"));
      } catch {
        return false;
      }
    }
    function validRendezvous(value, { nonce, fingerprint, roomId, code }, members) {
      return value?.action === "rendezvous" && value.nonce === nonce && value.fingerprint === fingerprint && value.roomId === roomId && value.code === code && Number.isSafeInteger(value.at) && Math.abs(Date.now() - value.at) <= 5 * 6e4 && members.some((member) => member.publicKey && member.publicKey === value.publicKey) && valid(value, value.publicKey);
    }
    function admissionPath(state, key) {
      const byKey = new Map(state.members.map((member) => [member.publicKey, member.admission]));
      const path2 = [], seen = /* @__PURE__ */ new Set();
      while (key && key !== state.authority?.publicKey && path2.length < 32 && !seen.has(key)) {
        const cert = byKey.get(key);
        if (!cert) return [];
        path2.unshift(cert);
        seen.add(key);
        key = cert.publicKey;
      }
      return key === state.authority?.publicKey ? path2 : [];
    }
    function verifiedPath(path2, root, room, ownerHash) {
      if (!root || !Array.isArray(path2) || !path2.length || path2.length > 32) return false;
      let issuer = root;
      const ids = /* @__PURE__ */ new Set(), keys = /* @__PURE__ */ new Set([root]), hashes = /* @__PURE__ */ new Set();
      for (const cert of path2) {
        if (!cert || cert.action !== "admit" || cert.roomId !== room.id || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(cert.memberId) || typeof cert.memberKey !== "string" || !/^[A-Za-z0-9_-]{59}$/.test(cert.memberKey) || !/^[a-f0-9]{64}$/.test(cert.tokenHash) || ids.has(cert.memberId) || keys.has(cert.memberKey) || hashes.has(cert.tokenHash) || cert.memberId === room.ownerId && (issuer !== root || ownerHash && cert.tokenHash !== ownerHash) || ownerHash && cert.tokenHash === ownerHash && cert.memberId !== room.ownerId || !valid(cert, issuer)) return false;
        ids.add(cert.memberId);
        keys.add(cert.memberKey);
        hashes.add(cert.tokenHash);
        issuer = cert.memberKey;
      }
      return true;
    }
    function validAdmissions(state) {
      const members = state.members.filter((member) => member.admission);
      if (!members.length) return true;
      const paths = /* @__PURE__ */ new Map(), root = state.authority?.publicKey;
      for (const member of members) {
        const cert = member.admission;
        if (cert.memberKey !== member.publicKey || cert.memberId !== member.identity.id || cert.tokenHash !== member.tokenHash || paths.has(cert.memberKey) || !verifiedPath([cert], cert.publicKey, state.room, state.ownerTokenHash) || cert.memberId === state.room.ownerId && cert.publicKey !== root) return false;
        paths.set(cert.memberKey, cert.publicKey);
      }
      for (let key of paths.keys()) {
        let depth = 0;
        while (key && key !== root && depth++ < 32) key = paths.get(key);
        if (!root || key !== root) return false;
      }
      return true;
    }
    module2.exports = { canonical, seal, valid, validRendezvous, createKey, memberKey, memberPublic, admissionPath, verifiedPath, validAdmissions };
  }
});

// pilot/peer-store.cjs
var require_peer_store = __commonJS({
  "pilot/peer-store.cjs"(exports2, module2) {
    "use strict";
    var fs2 = require("node:fs");
    var path2 = require("node:path");
    var { randomUUID } = require("node:crypto");
    var succession2 = require_succession();
    var authority2 = require_room_authority();
    var { decodeInvite: decodeInvite2 } = require_direct_invite();
    function contactList(old, added, ownerContact) {
      const byPin = /* @__PURE__ */ new Map();
      for (const text of [...old, ...added, ...ownerContact ? [ownerContact] : []]) {
        const { fingerprint } = decodeInvite2(text, { allowExpired: true });
        byPin.set(fingerprint, text);
      }
      const list = [...byPin.values()];
      if (ownerContact) {
        const index = list.indexOf(ownerContact);
        if (index >= 0) list.splice(index, 1);
        list.unshift(ownerContact);
      }
      return list.slice(0, 40);
    }
    function atomic(file, value) {
      fs2.mkdirSync(path2.dirname(file), { recursive: true, mode: 448 });
      const temp = file + "." + randomUUID() + ".tmp";
      try {
        const fd = fs2.openSync(temp, "wx", 384);
        try {
          fs2.writeFileSync(fd, JSON.stringify(value));
          fs2.fsyncSync(fd);
        } finally {
          fs2.closeSync(fd);
        }
        fs2.renameSync(temp, file);
      } finally {
        fs2.rmSync(temp, { force: true });
      }
    }
    function createPeerStore2(profile) {
      const file = path2.join(profile, "peer-rooms-v2.json");
      let data = { version: 2, port: 0, rooms: {}, deleted: {}, ownerKeys: {} };
      try {
        if (fs2.statSync(file).size > 64 * 1024 * 1024) throw Error("Arquivo grande demais");
        const saved = JSON.parse(fs2.readFileSync(file, "utf8"));
        if (saved.version !== 2 || !saved.rooms || !saved.deleted || Object.keys(saved.rooms).length > 32) throw Error("Formato inv\xE1lido");
        for (const entry of Object.values(saved.rooms)) {
          succession2.checkState(entry.state, entry.proof, { durable: true });
          if (!Array.isArray(entry.contacts) || entry.contacts.length > 40) throw Error("Contatos inv\xE1lidos");
        }
        for (const tomb of Object.values(saved.deleted)) if (!authority2.valid(tomb.record, tomb.record.publicKey)) throw Error("Exclus\xE3o inv\xE1lida");
        data = { ...saved, ownerKeys: saved.ownerKeys ?? {} };
      } catch (error) {
        if (error.code !== "ENOENT") throw new Error("A c\xF3pia local de salas est\xE1 inv\xE1lida. O arquivo foi preservado.", { cause: error });
      }
      const commit = (next) => {
        if (Buffer.byteLength(JSON.stringify(next)) > 64 * 1024 * 1024) throw Error("O armazenamento local de salas atingiu o limite. Os dados anteriores foram preservados.");
        atomic(file, next);
        data = next;
      };
      return {
        get migrationDone() {
          return data.migrationDone === true;
        },
        markMigrated() {
          commit({ ...data, migrationDone: true });
        },
        signOwner(value, create = false) {
          const id = value.roomId ?? value.room?.id;
          if (!data.ownerKeys[id] && create) commit({ ...data, ownerKeys: { ...data.ownerKeys, [id]: authority2.createKey() } });
          if (!data.ownerKeys[id]) throw Error("A chave do dono desta sala n\xE3o est\xE1 neste computador.");
          return authority2.seal(value, data.ownerKeys[id]);
        },
        get port() {
          return data.port;
        },
        setPort(port) {
          if (data.port !== port) commit({ ...data, port });
        },
        entries: () => Object.values(data.rooms),
        deletions: () => Object.values(data.deleted),
        get: (id) => data.rooms[id],
        deletion: (id) => data.deleted[id],
        certifyKnownMember(id, memberHash) {
          const entry = data.rooms[id];
          if (!entry || entry.selfId !== entry.state.room.ownerId || !data.ownerKeys[id]) return;
          const member = entry.state.members.find((m) => m.tokenHash === memberHash);
          if (!member?.publicKey || member.admission) return;
          const cert = this.signOwner({ action: "admit", roomId: id, memberId: member.identity.id, memberKey: member.publicKey, tokenHash: member.tokenHash });
          return this.admitPath(id, [cert]);
        },
        admitPath(id, path3) {
          const entry = data.rooms[id], state = entry?.state;
          if (!state || !authority2.verifiedPath(path3, state.authority?.publicKey, state.room, state.ownerTokenHash)) throw Error("Admiss\xE3o n\xE3o autorizada.");
          const members = state.members.slice();
          let changed = false;
          for (const cert of path3) {
            const index = members.findIndex((m) => m.tokenHash === cert.tokenHash || m.identity.id === cert.memberId || m.publicKey === cert.memberKey);
            if (index >= 0) {
              const member = members[index];
              if (member.identity.id !== cert.memberId || member.tokenHash !== cert.tokenHash || member.publicKey !== cert.memberKey) throw Error("A identidade admitida mudou.");
              if (!member.admission) {
                members[index] = { ...member, admission: cert };
                changed = true;
              }
            } else {
              if (members.length >= 32) throw Error("Limite de participantes atingido.");
              members.push({ identity: { id: cert.memberId, name: "Participante", initials: "P", color: "gold" }, connectionId: cert.memberId, media: {}, tokenHash: cert.tokenHash, publicKey: cert.memberKey, admission: cert });
              changed = true;
            }
          }
          if (changed) {
            const next = { ...state, members };
            next.stateId = succession2.stateId(next);
            this.remember(next, entry.proof);
          }
          return data.rooms[id];
        },
        remember(state, proof, contacts = [], images = {}, sourceContact) {
          const self = succession2.checkState(state, proof, { durable: true }), id = state.roomId, old = data.rooms[id];
          if (old && self.identity.id !== old.selfId) throw Error("A identidade local da sala mudou.");
          if (!old && Object.keys(data.rooms).length >= 32) throw Error("Limite de 32 salas salvas atingido.");
          if (data.deleted[id]) return false;
          if (old && (old.state.room.ownerId !== state.room.ownerId || old.state.ownerTokenHash !== state.ownerTokenHash)) throw Error("A autoridade da sala mudou.");
          if (state.authority && !authority2.valid(state.authority, state.authority.publicKey)) throw Error("Assinatura da sala inv\xE1lida.");
          if (!authority2.validAdmissions(state)) throw Error("Certificado de admiss\xE3o inv\xE1lido.");
          if (state.authority && authority2.canonical(state.authority.room) !== authority2.canonical(state.room)) throw Error("Os dados da sala n\xE3o correspondem \xE0 assinatura.");
          if (old?.state.authority && (state.authority?.publicKey !== old.state.authority.publicKey || !authority2.valid(state.authority, old.state.authority.publicKey))) throw Error("A autoridade da sala mudou.");
          if (old && state.room.updatedAt < old.state.room.updatedAt) return false;
          if (old && state.room.updatedAt === old.state.room.updatedAt && (state.term < old.state.term || state.term === old.state.term && state.revision < old.state.revision)) return false;
          const ownerContact = (sourceContact && state.coordinatorId === state.room.ownerId ? sourceContact : void 0) ?? old?.ownerContact;
          const all = contactList(old?.contacts ?? [], [...contacts, ...state.candidates.map((c) => c.invitation)], ownerContact);
          const filter = (ids, values) => Object.fromEntries([...new Set(ids.filter(Boolean))].filter((id2) => values[id2] !== void 0).map((id2) => [id2, values[id2]]));
          const assets = filter([state.room.visual?.imageId, state.room.visual?.bannerId], { ...old?.assets, ...images.assets });
          const avatars = filter(state.members.map((m) => m.identity.avatarId), { ...old?.avatars, ...images.avatars });
          const entry = structuredClone({ state, proof, selfId: self.identity.id, ownerContact, contacts: all, assets, avatars });
          commit({ ...data, rooms: { ...data.rooms, [id]: entry } });
          return true;
        },
        remove(record) {
          const id = record?.roomId, entry = data.rooms[id], previous = data.deleted[id];
          const pk = entry?.state.authority?.publicKey ?? previous?.record.publicKey;
          if (!pk || record.action !== "delete" || record.ownerId !== (entry?.state.room.ownerId ?? previous.record.ownerId) || !authority2.valid(record, pk)) throw Error("Exclus\xE3o de sala n\xE3o autorizada.");
          if (previous) return false;
          const rooms = { ...data.rooms }, ownerKeys = { ...data.ownerKeys };
          delete rooms[id];
          delete ownerKeys[id];
          commit({ ...data, rooms, ownerKeys, deleted: { ...data.deleted, [id]: { record, claims: entry.state.members.map((m) => ({ tokenHash: m.tokenHash, publicKey: m.publicKey })), contacts: entry.contacts, proof: entry.proof } } });
          return true;
        },
        updateContacts(id, contacts) {
          const entry = data.rooms[id];
          if (entry) {
            const next = contactList(entry.contacts, contacts, entry.ownerContact);
            if (JSON.stringify(next) !== JSON.stringify(entry.contacts)) commit({ ...data, rooms: { ...data.rooms, [id]: { ...entry, contacts: next } } });
          }
        }
      };
    }
    module2.exports = { createPeerStore: createPeerStore2, atomic };
  }
});

// pilot/server.cjs
var require_server = __commonJS({
  "pilot/server.cjs"(exports2, module2) {
    "use strict";
    var { createHash: createHash2, createHmac, randomBytes: randomBytes2, randomInt, randomUUID, timingSafeEqual: timingSafeEqual2 } = require("node:crypto");
    var fs2 = require("node:fs");
    var { dirname } = require("node:path");
    var { createServer } = require("node:http");
    var { WebSocket: WebSocket2, WebSocketServer: WebSocketServer2 } = require_ws();
    var succession2 = require_succession();
    var authority2 = require_room_authority();
    var roomAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    var roomKinds = /* @__PURE__ */ new Set(["screen", "cinema", "focus"]);
    var defaultIceServers = [
      { urls: "stun:stun.cloudflare.com:3478" },
      { urls: "stun:stun.l.google.com:19302" }
    ];
    var maxConnections = 32;
    var maxRooms = 32;
    var maxSessions = 128;
    var maxPayload2 = 2 * 1024 * 1024;
    var maxBufferedBytes = 2 * 1024 * 1024;
    var authTimeout = 6e3;
    var heartbeatInterval = 15e3;
    var retention = 30 * 6e4;
    var PilotError = class extends Error {
      constructor(code, message) {
        super(message);
        this.code = code;
      }
    };
    function requireValue(value, code, message) {
      if (!value) throw new PilotError(code, message);
    }
    function record(value) {
      return value && typeof value === "object" && !Array.isArray(value);
    }
    function clean(value) {
      return typeof value === "string" ? value.normalize("NFC").trim().replace(/\s+/g, " ") : "";
    }
    function validText(value, limit) {
      return typeof value === "string" && value.length <= limit && !/[\u0000-\u001f\u007f]/u.test(value);
    }
    function digest(value) {
      return createHash2("sha256").update(value).digest();
    }
    function identityName(value) {
      const name = clean(value);
      requireValue(name && validText(name, 40), "INVALID_NAME", "Use entre 1 e 40 caracteres para seu nome.");
      const initials = name.split(" ").slice(0, 2).map((word) => [...word][0]).join("").toLocaleUpperCase("pt-BR");
      return { name, initials };
    }
    function roomInput2(value) {
      requireValue(record(value), "INVALID_REQUEST", "Confira os dados da sala.");
      const name = clean(value.name);
      const description = typeof value.description === "string" ? value.description.trim() : "";
      requireValue(name.length >= 3 && validText(name, 40), "INVALID_NAME", "Use entre 3 e 40 caracteres para o nome.");
      requireValue(description.length <= 160, "INVALID_DESCRIPTION", "Use at\xE9 160 caracteres na descri\xE7\xE3o.");
      requireValue(roomKinds.has(value.kind), "INVALID_KIND", "Escolha um tipo de sala.");
      requireValue(value.capacity === void 0 || value.capacity === maxConnections || Number.isInteger(value.capacity) && value.capacity >= 2 && value.capacity <= 6, "INVALID_CAPACITY", "Escolha uma capacidade entre 2 e 6 pessoas.");
      return {
        name,
        description,
        kind: value.kind,
        capacity: value.capacity ?? maxConnections,
        ...value.visual === void 0 ? {} : { visual: roomVisual(value.visual) }
      };
    }
    function roomVisual(value) {
      requireValue(record(value), "INVALID_VISUAL", "Confira as imagens da sala.");
      const result = {};
      if (value.color !== void 0) {
        requireValue(typeof value.color === "string" && /^#[a-f0-9]{6}$/i.test(value.color), "INVALID_VISUAL", "Escolha uma cor v\xE1lida.");
        result.color = value.color.toUpperCase();
      }
      if (value.icon !== void 0) {
        requireValue(roomKinds.has(value.icon), "INVALID_VISUAL", "Escolha um \xEDcone v\xE1lido.");
        result.icon = value.icon;
      }
      for (const key of ["image", "banner"]) if (value[key] !== void 0) {
        const data = value[key], max = key === "image" ? 32 * 1024 : 384 * 1024;
        if (data === null) {
          result[key] = null;
          continue;
        }
        const match = typeof data === "string" && /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
        requireValue(match && data.length <= Math.ceil(max / 3) * 4 + 40, "INVALID_VISUAL", "A imagem da sala \xE9 grande demais.");
        const bytes = Buffer.from(match[2], "base64"), format = match[1];
        const valid = format === "png" ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) : format === "jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
        requireValue(valid && bytes.length > 0 && bytes.length <= max && bytes.toString("base64") === match[2], "INVALID_VISUAL", "A imagem da sala \xE9 inv\xE1lida.");
        result[key] = data;
      }
      for (const key of ["imageId", "bannerId"]) if (value[key] !== void 0) {
        requireValue(typeof value[key] === "string" && /^[a-f0-9]{64}$/.test(value[key]), "INVALID_VISUAL", "A refer\xEAncia da imagem \xE9 inv\xE1lida.");
        result[key] = value[key];
      }
      if (value.bannerFraming !== void 0) {
        const f = value.bannerFraming;
        requireValue(record(f) && Object.keys(f).length === 3 && ["x", "y", "zoom"].every((key) => Number.isFinite(f[key])) && f.x >= 0 && f.x <= 1 && f.y >= 0 && f.y <= 1 && f.zoom >= 1 && f.zoom <= 4, "INVALID_VISUAL", "O enquadramento do banner \xE9 inv\xE1lido.");
        result.bannerFraming = { x: f.x, y: f.y, zoom: f.zoom };
      }
      return result;
    }
    function avatarData(value) {
      if (value === null) return null;
      const match = typeof value === "string" && /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
      requireValue(match && value.length <= 44e3, "INVALID_AVATAR", "Use uma foto PNG, JPEG ou WebP de at\xE9 32 KB.");
      const bytes = Buffer.from(match[2], "base64");
      const signature = match[1] === "png" ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) : match[1] === "jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 : bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
      requireValue(bytes.length > 0 && bytes.length <= 32 * 1024 && bytes.toString("base64") === match[2] && signature, "INVALID_AVATAR", "Use uma foto PNG, JPEG ou WebP de at\xE9 32 KB.");
      return value;
    }
    function replicaAssets(state, suppliedImages, suppliedAvatars, cached) {
      const fields = roomInput2(state.room);
      requireValue(
        fields.visual?.image === void 0 && fields.visual?.banner === void 0 && Number.isSafeInteger(state.room.createdAt) && Number.isSafeInteger(state.room.updatedAt),
        "INVALID_VISUAL",
        "Os dados da sala s\xE3o inv\xE1lidos."
      );
      const assets = {}, avatars = {};
      for (const key of ["image", "banner"]) {
        const id = fields.visual?.[key + "Id"];
        if (!id) continue;
        const value = suppliedImages?.[id] === void 0 ? cached?.assets?.[id] : suppliedImages[id];
        if (value === void 0) continue;
        const data = roomVisual({ [key]: value })[key];
        requireValue(data && succession2.hash(data) === id, "INVALID_VISUAL", "A imagem da sala \xE9 inv\xE1lida.");
        assets[id] = data;
      }
      for (const { identity } of state.members) {
        identityName(identity.name);
        const id = identity.avatarId;
        if (!id || !/^[a-f0-9]{64}$/.test(id)) continue;
        const value = suppliedAvatars?.[id] === void 0 ? cached?.avatars?.[id] : suppliedAvatars[id];
        if (value === void 0) continue;
        const data = avatarData(value);
        requireValue(data && succession2.hash(data) === id, "INVALID_AVATAR", "A foto \xE9 inv\xE1lida.");
        avatars[id] = data;
      }
      return { assets, avatars };
    }
    function roomCode(value) {
      const code = typeof value === "string" && value.length <= 64 ? value.trim().replace(/[\s-]/g, "").toUpperCase() : "";
      requireValue(/^[A-HJ-NP-Z2-9]{8}$/.test(code), "INVALID_CODE", "Confira o c\xF3digo: s\xE3o 8 letras ou n\xFAmeros.");
      return code;
    }
    function signalPayload(kind, payload) {
      const code = "INVALID_SIGNAL";
      const message = "O sinal recebido \xE9 inv\xE1lido.";
      requireValue(record(payload), code, message);
      if (kind === "offer" || kind === "answer") {
        requireValue(payload.type === kind && typeof payload.sdp === "string" && payload.sdp.length && Buffer.byteLength(payload.sdp) <= 96 * 1024, code, message);
        return { type: kind, sdp: payload.sdp };
      }
      requireValue(kind === "ice", code, message);
      const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = payload;
      requireValue(typeof candidate === "string" && Buffer.byteLength(candidate) <= 4 * 1024 && (sdpMid == null || validText(sdpMid, 256)) && (sdpMLineIndex == null || Number.isInteger(sdpMLineIndex) && sdpMLineIndex >= 0 && sdpMLineIndex <= 65535) && (usernameFragment == null || validText(usernameFragment, 256)), code, message);
      const ice = { candidate, sdpMid, sdpMLineIndex, usernameFragment };
      requireValue(Buffer.byteLength(JSON.stringify(ice)) <= 4 * 1024, code, message);
      return ice;
    }
    function normalizeIceServers(iceServers) {
      if (!Array.isArray(iceServers) || iceServers.length < 1 || iceServers.length > 12) throw new Error("Configura\xE7\xE3o ICE inv\xE1lida.");
      return iceServers.map((entry) => {
        const urls = Array.isArray(entry?.urls) ? entry.urls : [entry?.urls];
        if (!urls.length || urls.length > 12 || urls.some((url) => !validText(url, 512) || !/^(stun|stuns|turn|turns):[^\s]+$/i.test(url))) {
          throw new Error("Configura\xE7\xE3o ICE inv\xE1lida.");
        }
        const { username, credential } = entry;
        const turn = urls.some((url) => /^turns?:/i.test(url));
        if (username !== void 0 && !validText(username, 512) || credential !== void 0 && !validText(credential, 512) || turn && (!username || !credential)) {
          throw new Error("Credenciais ICE inv\xE1lidas.");
        }
        return { urls: Array.isArray(entry.urls) ? [...urls] : urls[0], username, credential };
      });
    }
    function allowedOrigin(origin) {
      return origin === void 0 || /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(origin);
    }
    function rateLimit(burst, refillPerSecond) {
      let tokens = burst;
      let updatedAt = performance.now();
      return () => {
        const now = performance.now();
        tokens = Math.min(burst, tokens + (now - updatedAt) * refillPerSecond / 1e3);
        updatedAt = now;
        if (tokens < 1) return false;
        tokens -= 1;
        return true;
      };
    }
    function createPilotServer2({ accessKey, iceServers = defaultIceServers, host = "127.0.0.1", port = 1471, storagePath, directMode = false, persistentHost = false, replica, beforeMembership, canAdmitRoom, onCheckpoint, onDeleted, signOwner } = {}) {
      if (!validText(accessKey, 256) || !accessKey.trim()) throw new Error("Configure uma chave de acesso para o piloto.");
      if (!["127.0.0.1", "localhost", "::1"].includes(host) || !Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error("Configure um endere\xE7o de loopback e uma porta v\xE1lidos.");
      }
      const keyHash = digest(accessKey);
      const configuredIce = directMode ? [] : normalizeIceServers(iceServers);
      const grants = /* @__PURE__ */ new Map();
      const health = JSON.stringify({
        ok: true,
        protocol: 1,
        turn: configuredIce.some(({ urls }) => [urls].flat().some((url) => /^turns?:/i.test(url)))
      });
      const rooms = /* @__PURE__ */ new Map();
      const roomsByCode = /* @__PURE__ */ new Map();
      const sessions = /* @__PURE__ */ new Map();
      const avatars = /* @__PURE__ */ new Map();
      const roomAssets = /* @__PURE__ */ new Map();
      const limitInvitations = rateLimit(64, 2);
      let revision = 0;
      let ghostTimer;
      let savedIdentities = /* @__PURE__ */ new Map();
      if (storagePath) {
        let contents;
        try {
          contents = fs2.readFileSync(storagePath, "utf8");
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
        }
        if (contents !== void 0) {
          try {
            const saved = JSON.parse(contents);
            if (saved.version !== 1 || !Array.isArray(saved.rooms) || !Array.isArray(saved.identities) || !record(saved.assets)) throw Error();
            const ids = /* @__PURE__ */ new Set();
            for (const { tokenHash, id, knownRooms } of saved.identities) {
              if (!/^[a-f0-9]{64}$/.test(tokenHash) || !validText(id, 64) || !id || ids.has(id) || savedIdentities.has(tokenHash) || !Array.isArray(knownRooms)) throw Error();
              savedIdentities.set(tokenHash, { id, knownRooms });
              ids.add(id);
            }
            for (const fields of saved.rooms) {
              roomInput2(fields);
              if (!validText(fields.id, 64) || !fields.id || rooms.has(fields.id) || roomCode(fields.code) !== fields.code || roomsByCode.has(fields.code) || !ids.has(fields.ownerId) || !Number.isFinite(fields.createdAt) || !Number.isFinite(fields.updatedAt)) throw Error();
              for (const key of ["image", "banner"]) {
                if (fields.visual?.[key] !== void 0) throw Error();
                const id = fields.visual?.[key + "Id"];
                if (!id) continue;
                const data = saved.assets[id];
                roomVisual({ [key]: data });
                if (digest(data).toString("hex") !== id) throw Error();
                roomAssets.set(id, data);
              }
              const room = { fields, members: /* @__PURE__ */ new Set(), emptySince: null };
              rooms.set(fields.id, room);
              roomsByCode.set(fields.code, room);
            }
            for (const { knownRooms } of savedIdentities.values()) if (knownRooms.some((id) => !rooms.has(id))) throw Error();
          } catch (cause) {
            throw new Error("O arquivo de salas do piloto est\xE1 inv\xE1lido. Restaure uma c\xF3pia para continuar.", { cause });
          }
        }
      }
      function persistRoom(session, fields, remove = false) {
        if (!storagePath || session.grant) return;
        const identities = new Map(savedIdentities);
        const tokenHash = digest(session.token).toString("hex");
        const roomFields = new Map([...rooms].map(([id, room]) => [id, room.fields]));
        if (remove) {
          roomFields.delete(fields.id);
          for (const [key, identity] of identities) {
            const knownRooms = identity.knownRooms.filter((id) => id !== fields.id);
            if (knownRooms.length) identities.set(key, { ...identity, knownRooms });
            else identities.delete(key);
          }
        } else {
          roomFields.set(fields.id, fields);
          identities.set(tokenHash, { id: session.identity.id, knownRooms: [.../* @__PURE__ */ new Set([...session.knownRooms, fields.id])] });
        }
        const assets = {};
        for (const { visual } of roomFields.values()) {
          for (const id of [visual?.imageId, visual?.bannerId]) if (id) assets[id] = roomAssets.get(id);
        }
        const data = JSON.stringify({
          version: 1,
          rooms: [...roomFields.values()],
          assets,
          identities: [...identities].map(([tokenHash2, identity]) => ({ tokenHash: tokenHash2, ...identity }))
        });
        const temp = storagePath + "." + randomUUID() + ".tmp";
        fs2.mkdirSync(dirname(storagePath), { recursive: true, mode: 448 });
        const fd = fs2.openSync(temp, "wx", 384);
        try {
          try {
            fs2.writeFileSync(fd, data);
            fs2.fsyncSync(fd);
          } finally {
            fs2.closeSync(fd);
          }
          fs2.renameSync(temp, storagePath);
        } finally {
          fs2.rmSync(temp, { force: true });
        }
        savedIdentities = identities;
      }
      const server = createServer({ maxHeaderSize: 8192, requestTimeout: 1e4, headersTimeout: 1e4 }, (request, response) => {
        if (request.url !== "/health" || request.method !== "GET") {
          response.writeHead(404).end();
          return;
        }
        response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(health);
      });
      server.maxConnections = maxConnections * 2;
      const wss = new WebSocketServer2({ noServer: true, perMessageDeflate: false, maxPayload: maxPayload2, closeTimeout: 2e3 });
      function upgrade(request, socket, head, grant) {
        let rejection;
        if (request.url !== "/signal") rejection = "404 Not Found";
        else if (!allowedOrigin(request.headers.origin)) rejection = "403 Forbidden";
        else if (wss.clients.size >= maxConnections) rejection = "503 Service Unavailable";
        if (rejection) {
          socket.end(`HTTP/1.1 ${rejection}\r
Connection: close\r
Content-Length: 0\r
\r
`);
          return;
        }
        wss.handleUpgrade(request, socket, head, (ws) => {
          ws.directGrant = grant;
          wss.emit("connection", ws);
        });
      }
      server.on("upgrade", (request, socket, head) => upgrade(request, socket, head));
      function validGrant({ roomId, code, token, expiresAt }) {
        if (arguments[0].membershipProof) {
          const room = rooms.get(roomId), proof = arguments[0].membershipProof;
          if (!succession2.token(proof)) return;
          const claim = room?.knownMembers?.get(succession2.hash(proof)) ?? replica?.claims?.get(succession2.hash(proof));
          if (room && room.fields.code === code && succession2.token(proof) && claim) return { roomId, code, token, expiresAt: Number.MAX_SAFE_INTEGER, membershipProof: proof };
          return;
        }
        const grant = grants.get(roomId);
        return grant && grant.code === code && grant.expiresAt === expiresAt && grant.expiresAt > Date.now() && validText(token, 64) && timingSafeEqual2(digest(token), digest(grant.token)) ? grant : void 0;
      }
      function send2(socket, value) {
        if (socket?.readyState !== WebSocket2.OPEN) return;
        if (socket.bufferedAmount > maxBufferedBytes) {
          socket.terminate();
          return;
        }
        socket.send(JSON.stringify(value), (error) => {
          if (error) socket.terminate();
        });
      }
      function roomRecord(room) {
        const members = [...room.members].map((member) => ({ ...member.identity, connectionId: member.connectionId, ...member.media.get(room.fields.id) }));
        return { ...room.fields, members };
      }
      function storeRoomVisual(input, previous = {}) {
        if (!input.visual) return input;
        const visual = { ...input.visual };
        for (const key of ["image", "banner"]) if (visual[key]) {
          const data = visual[key], id = digest(data).toString("hex");
          roomAssets.set(id, data);
          visual[key + "Id"] = id;
          delete visual[key];
        } else if (visual[key] === null) {
          delete visual[key];
          delete visual[key + "Id"];
        } else if (visual[key + "Id"]) {
          requireValue(visual[key + "Id"] === previous[key + "Id"] && roomAssets.has(visual[key + "Id"]), "INVALID_VISUAL", "Esta imagem n\xE3o pertence \xE0 sala.");
        }
        const retained = new Set([...rooms.values()].flatMap((r) => [r.fields.visual?.imageId, r.fields.visual?.bannerId]));
        retained.add(visual.imageId);
        retained.add(visual.bannerId);
        for (const id of roomAssets.keys()) if (!retained.has(id)) roomAssets.delete(id);
        return { ...input, visual };
      }
      function list(session) {
        return [...session.knownRooms].map((id) => rooms.get(id)).filter(Boolean).sort((left, right) => right.fields.createdAt - left.fields.createdAt).map(roomRecord);
      }
      function snapshot(session) {
        return { rooms: list(session), activeRoomId: session.activeRoomId, joinedRoomIds: [...session.joinedRooms], revision };
      }
      function sendAvatars(session) {
        const ids = /* @__PURE__ */ new Set([session.identity.avatarId, ...list(session).flatMap((room) => room.members.map((member) => member.avatarId))]);
        for (const id of ids) if (id && avatars.has(id) && !session.sentAvatars.has(id)) {
          send2(session.socket, { event: "avatar", data: { id, avatarUrl: avatars.get(id) } });
          session.sentAvatars.add(id);
          if (session.sentAvatars.size > 256) session.sentAvatars.delete(session.sentAvatars.values().next().value);
        }
      }
      function collectAvatars() {
        const retained = new Set([...sessions.values()].map((session) => session.identity.avatarId));
        if (replica) for (const room of rooms.values()) for (const member of room.members) retained.add(member.identity.avatarId);
        for (const id of avatars.keys()) if (!retained.has(id)) avatars.delete(id);
      }
      function markViewers(room, changed) {
        room.idleDelivery = void 0;
        for (const session of sessions.values()) {
          if (session.knownRooms.has(room.fields.id)) changed.add(session);
        }
      }
      function roomProof(session, roomId) {
        return session.roomProof ?? createHmac("sha256", session.token).update("oleaf-room:" + roomId).digest("base64url");
      }
      function roomCheckpoint(room) {
        if (!directMode) return;
        if (room.delegated) return room.delegated;
        const roomId = room.fields.id, grant = directMode ? issueGrant(roomId, room.fields.code) : grants.get(roomId);
        if (!grant || grant.expiresAt <= Date.now()) return;
        const coordinatorId = room.coordinatorId ?? room.fields.ownerId;
        const entries = [...room.members];
        const ownerSession = [...sessions.values()].find((s) => !s.grant && s.socket?.readyState === WebSocket2.OPEN && s.identity.id === room.fields.ownerId && s.knownRooms.has(roomId));
        const idleOwner = ownerSession && !room.members.has(ownerSession);
        if (!entries.some((m) => m.identity.id === coordinatorId) && !idleOwner && !replica?.durable && !(persistentHost && [...room.knownMembers?.values() ?? []].some((m) => m.identity.id === coordinatorId))) return;
        const present = entries.map((m) => ({
          identity: { ...m.identity },
          connectionId: m.connectionId,
          media: { ...m.media.get(roomId) },
          tokenHash: m.tokenHash ?? succession2.hash(roomProof(m, roomId)),
          publicKey: m.publicKey ?? (m.ghost ? void 0 : authority2.memberPublic(roomProof(m, roomId)))
        }));
        room.knownMembers ??= /* @__PURE__ */ new Map();
        if (idleOwner) {
          const tokenHash = succession2.hash(roomProof(ownerSession, roomId));
          room.knownMembers.set(tokenHash, {
            identity: { ...ownerSession.identity },
            connectionId: ownerSession.connectionId,
            media: {},
            tokenHash,
            publicKey: authority2.memberPublic(roomProof(ownerSession, roomId))
          });
        }
        for (const member of present) room.knownMembers.set(member.tokenHash, member);
        const members = [...room.knownMembers.values()].map((m) => present.find((p) => p.tokenHash === m.tokenHash) ?? { ...m, media: {} });
        const ownerTokenHash = room.ownerTokenHash ?? members.find((m) => m.identity.id === room.fields.ownerId)?.tokenHash;
        if (!ownerTokenHash) return;
        if (!room.authority && signOwner && ownerSession) room.authority = signOwner({ action: "room", room: room.fields }, true);
        room.admissions ??= /* @__PURE__ */ new Map();
        for (const member of members) {
          if (!member.publicKey || !room.authority) continue;
          const existing = room.admissions.get(member.tokenHash);
          if (existing) {
            member.admission = existing;
            continue;
          }
          const value = { action: "admit", roomId, memberId: member.identity.id, tokenHash: member.tokenHash, memberKey: member.publicKey };
          const cert = signOwner ? signOwner(value) : replica?.signAdmission?.(value);
          if (cert) {
            room.admissions.set(member.tokenHash, cert);
            member.admission = cert;
          }
        }
        const data = {
          v: 1,
          roomId,
          term: room.term ?? 1,
          coordinatorId,
          ownerTokenHash,
          revision,
          room: room.fields,
          grant,
          members,
          candidates: []
        };
        if (room.authority) data.authority = room.authority;
        data.stateId = succession2.stateId(data);
        for (const [peerId, invitation] of room.ready ?? []) {
          if (!members.some((m) => m.identity.id === peerId)) continue;
          data.candidates.push({ peerId, invitation });
          if (Buffer.byteLength(JSON.stringify(data)) > 126 * 1024) {
            data.candidates.pop();
            break;
          }
        }
        if (data.candidates.length) data.successorId = data.candidates[0].peerId;
        return data;
      }
      function broadcast(changed) {
        if (closing) return;
        const checkpoints = /* @__PURE__ */ new Map();
        for (const session of changed) {
          if (session.socket?.readyState === WebSocket2.OPEN) {
            sendAvatars(session);
            send2(session.socket, { event: "snapshot", data: snapshot(session) });
            if (directMode) for (const id of session.knownRooms) {
              const room = rooms.get(id);
              if (!room || !room.members.has(session) && room.fields.ownerId !== session.identity.id) continue;
              const idle = !room.members.size && !session.grant && !room.delegated;
              const grant = idle ? issueGrant(id, room.fields.code) : void 0;
              const profile = idle ? JSON.stringify(session.identity) : void 0;
              const last = room.idleDelivery;
              if (idle && last?.connectionId === session.connectionId && last.profile === profile && last.grant === grant && last.fields === room.fields) continue;
              if (!checkpoints.has(id)) checkpoints.set(id, roomCheckpoint(room));
              const data = checkpoints.get(id);
              if (data) {
                onCheckpoint?.(data, roomProof(session, id), Object.fromEntries(roomAssets), Object.fromEntries(avatars), !session.grant);
                send2(session.socket, { event: "succession", data, proof: roomProof(session, id) });
                if (idle) room.idleDelivery = { connectionId: session.connectionId, profile, grant, fields: room.fields };
              }
            }
          }
        }
      }
      function delegateIfReady(session, roomId) {
        const room = rooms.get(roomId);
        if (!room || session.identity.id !== (room.coordinatorId ?? room.fields.ownerId)) return;
        const plan = roomCheckpoint(room);
        if (plan?.successorId) room.delegated = { ...plan, delegated: true, revision: revision + 1 };
      }
      function checkMoved(room) {
        if (!room.delegated) return;
        const moved = new PilotError("ROOM_MOVED", "A sala est\xE1 em outro coordenador.");
        moved.redirectInvitation = room.delegated.candidates[0].invitation;
        throw moved;
      }
      function leave(session, changed, roomId = session.activeRoomId) {
        const room = rooms.get(roomId);
        session.lastRoomIds.delete(roomId);
        session.joinedRooms.delete(roomId);
        session.media.delete(roomId);
        if (session.activeRoomId === roomId) session.activeRoomId = [...session.joinedRooms].at(-1) ?? null;
        changed.add(session);
        if (!room) return;
        room.ready?.delete(session.identity.id);
        room.members.delete(session);
        if (!room.members.size) room.emptySince = Date.now();
        markViewers(room, changed);
      }
      function checkCoordinator(room) {
        requireValue(!canAdmitRoom || canAdmitRoom(room.fields.id), "COORDINATOR_PENDING", "Aguarde a confirma\xE7\xE3o de quem hospeda esta sala.");
      }
      function join(session, room, changed) {
        if (session.joinedRooms.has(room.fields.id)) {
          session.activeRoomId = room.fields.id;
          changed.add(session);
          return;
        }
        checkCoordinator(room);
        requireValue(room.members.size < room.fields.capacity, "ROOM_FULL", "A sala est\xE1 cheia.");
        if (directMode && room.knownMembers?.size >= 32) requireValue(room.knownMembers.has(succession2.hash(roomProof(session, room.fields.id))), "ROOM_FULL", "A sala atingiu o limite de participantes autorizados.");
        room.members.add(session);
        room.emptySince = null;
        session.activeRoomId = room.fields.id;
        session.joinedRooms.add(room.fields.id);
        session.knownRooms.add(room.fields.id);
        if (directMode) {
          room.knownMembers ??= /* @__PURE__ */ new Map();
          const proof = roomProof(session, room.fields.id), tokenHash = session.tokenHash ?? succession2.hash(proof);
          room.knownMembers.set(tokenHash, { identity: { ...session.identity }, connectionId: session.connectionId, media: {}, tokenHash, publicKey: authority2.memberPublic(proof) });
          if (session.grant && !session.grant.membershipProof) {
            session.grant = { ...session.grant, membershipProof: proof, expiresAt: Number.MAX_SAFE_INTEGER };
            clearTimeout(session.socket?.admissionExpiry);
          }
        }
        markViewers(room, changed);
      }
      function removeRoom(room, changed) {
        grants.delete(room.fields.id);
        for (const session of sessions.values()) {
          if (session.grant?.roomId === room.fields.id) {
            const socket = session.socket;
            setImmediate(() => socket?.close(1008, "Sala encerrada"));
          }
        }
        markViewers(room, changed);
        for (const member of room.members) {
          if (member.ghost) room.members.delete(member);
          else leave(member, changed, room.fields.id);
        }
        for (const session of sessions.values()) {
          session.knownRooms.delete(room.fields.id);
          session.lastRoomIds.delete(room.fields.id);
        }
        roomsByCode.delete(room.fields.code);
        rooms.delete(room.fields.id);
      }
      function newRoomCode() {
        for (let attempt = 0; attempt < 24; attempt++) {
          const code = Array.from({ length: 8 }, () => roomAlphabet[randomInt(roomAlphabet.length)]).join("");
          if (!roomsByCode.has(code)) return code;
        }
        throw new PilotError("CODE_UNAVAILABLE", "N\xE3o foi poss\xEDvel gerar um c\xF3digo \xFAnico. Tente novamente.");
      }
      function invitedRoom(session, value) {
        requireValue(session.inviteLimit(), "RATE_LIMITED", "Aguarde alguns segundos e tente o c\xF3digo novamente.");
        const code = roomCode(value);
        requireValue(!session.grant || session.grant.code === code, "NOT_ALLOWED", "Este convite pertence a outra sala.");
        requireValue(limitInvitations(), "RATE_LIMITED", "Aguarde alguns segundos e tente o c\xF3digo novamente.");
        const room = roomsByCode.get(code);
        requireValue(room, "NOT_FOUND", "N\xE3o encontramos uma sala com esse c\xF3digo.");
        checkMoved(room);
        return room;
      }
      function ownedRoom(session, id, action) {
        const room = rooms.get(id);
        requireValue(room && session.knownRooms.has(id), "NOT_FOUND", "Esta sala n\xE3o est\xE1 mais dispon\xEDvel.");
        requireValue(room.fields.ownerId === session.identity.id, "NOT_ALLOWED", `Somente quem criou a sala pode ${action}.`);
        checkMoved(room);
        return room;
      }
      function assertUniqueName(session, name, except) {
        const duplicate = [...session.knownRooms].some((id) => {
          const room = rooms.get(id);
          return room && id !== except && room.fields.ownerId === session.identity.id && room.fields.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR");
        });
        requireValue(!duplicate, "DUPLICATE_NAME", "J\xE1 existe uma sala com esse nome.");
      }
      function detach(session, changed) {
        const remembered = new Set(session.joinedRooms);
        session.lastFocusedRoomId = session.activeRoomId;
        for (const id of [...session.joinedRooms]) leave(session, changed, id);
        session.lastRoomIds = remembered;
        session.socket = null;
        session.expiresAt = Date.now() + retention;
      }
      function authenticate(socket, data, changed) {
        const grant = socket.directGrant;
        const expectedKey = grant ? digest(grant.token) : keyHash;
        requireValue((!grant || validGrant(grant)) && validText(data.key, 256) && timingSafeEqual2(expectedKey, digest(data.key)), "UNAUTHORIZED", "A chave de acesso do piloto \xE9 inv\xE1lida.");
        const name = identityName(data.name);
        if (data.avatarUrl !== void 0) avatarData(data.avatarUrl);
        const token = validText(data.resumeToken, 64) ? data.resumeToken : void 0;
        if (grant?.membershipProof) requireValue(data.handover === true && token === grant.membershipProof, "UNAUTHORIZED", "Retome sua identidade autorizada nesta sala.");
        let session = sessions.get(token);
        const transferred = grant && succession2.token(token) && (replica?.claims.get(succession2.hash(token)) ?? rooms.get(grant.roomId)?.knownMembers?.get(succession2.hash(token)));
        if (data.handover === true) requireValue(grant && (transferred || session?.grant === grant), "UNAUTHORIZED", "Esta sess\xE3o n\xE3o foi transferida para esta sala.");
        const persisted = token && savedIdentities.get(digest(token).toString("hex"));
        requireValue((!session || session.grant?.token === grant?.token) && !(grant && persisted), "UNAUTHORIZED", "Esta sess\xE3o pertence a outra conex\xE3o.");
        if (session && !session.socket && session.expiresAt <= Date.now()) {
          sessions.delete(token);
          session = void 0;
        }
        if (session) {
          const previous = session.socket;
          if (previous) {
            detach(session, changed);
            previous.close(4001, "Sess\xE3o retomada");
            if (data.rejoin === true && changed.size) {
              revision++;
              broadcast(changed);
              changed.clear();
            }
          }
          Object.assign(session.identity, name);
        } else {
          requireValue(sessions.size < maxSessions, "PILOT_FULL", "O piloto est\xE1 ocupado. Tente novamente mais tarde.");
          const saved = persisted;
          session = {
            grant,
            roomProof: transferred ? token : void 0,
            token: saved || transferred ? token : randomBytes2(32).toString("base64url"),
            identity: transferred ? { ...transferred.identity, ...name } : { id: saved?.id ?? randomUUID(), ...name, color: "gold" },
            knownRooms: new Set(transferred ? [grant.roomId] : saved?.knownRooms),
            inviteLimit: rateLimit(8, 0.5),
            activeRoomId: null,
            joinedRooms: /* @__PURE__ */ new Set(),
            lastRoomIds: /* @__PURE__ */ new Set(),
            media: /* @__PURE__ */ new Map()
          };
          sessions.set(session.token, session);
        }
        session.socket = socket;
        session.sentAvatars = /* @__PURE__ */ new Set();
        const transferredRoom = transferred && rooms.get(grant.roomId);
        const ghost = transferredRoom && [...transferredRoom.members].find((m) => m.ghost && m.identity.id === session.identity.id);
        session.connectionId = ghost && data.handover === true ? ghost.connectionId : randomUUID();
        if (ghost) {
          transferredRoom.members.delete(ghost);
          join(session, transferredRoom, changed);
          if (data.handover === true) session.media.set(grant.roomId, { ...ghost.media.get(grant.roomId) });
        }
        session.expiresAt = null;
        if (data.avatarUrl !== void 0) setAvatar(session, data.avatarUrl);
        const previousRooms = data.rejoin === true ? [...session.lastRoomIds] : [];
        session.lastRoomIds.clear();
        for (const id of previousRooms) {
          const room = rooms.get(id);
          if (room && !room.delegated && room.members.size < room.fields.capacity) join(session, room, changed);
        }
        if (session.joinedRooms.has(session.lastFocusedRoomId)) session.activeRoomId = session.lastFocusedRoomId;
        changed.add(session);
        return session;
      }
      function setAvatar(session, value) {
        const avatar = avatarData(value);
        if (avatar === null) delete session.identity.avatarId;
        else {
          const id = digest(avatar).toString("hex");
          avatars.set(id, avatar);
          session.identity.avatarId = id;
        }
        collectAvatars();
      }
      function applyRequest(session, op, data, changed, invited) {
        if (session.grant && ["invite", "create", "update", "remove"].includes(op)) {
          const room = rooms.get(session.grant.roomId);
          const isOwner = room?.fields.ownerId === session.identity.id;
          const scoped = op === "invite" ? data.roomId : data.id;
          requireValue(room && scoped === session.grant.roomId && op !== "create" && (isOwner || op === "invite" && session.identity.id === room.coordinatorId), "NOT_ALLOWED", "Somente quem criou a sala pode fazer isso.");
        }
        switch (op) {
          case "invite": {
            requireValue(directMode, "UNKNOWN_OPERATION", "Convites diretos indispon\xEDveis.");
            if (replica && session.grant) return issueGrant(data.roomId, rooms.get(data.roomId).fields.code);
            const { id: roomId, code } = ownedRoom(session, data.roomId, "convidar").fields;
            return issueGrant(roomId, code);
          }
          case "successionReady": {
            const room = rooms.get(data.roomId);
            requireValue(directMode && room?.members.has(session) && session.identity.id !== (room.coordinatorId ?? room.fields.ownerId), "NOT_ALLOWED", "Entre nesta sala primeiro.");
            const current = roomCheckpoint(room);
            requireValue(
              !room.delegated && current && current.stateId === data.stateId && succession2.validCandidate(data.invitation, current.grant),
              "INVALID_SUCCESSION",
              "A prepara\xE7\xE3o desta sala foi atualizada."
            );
            room.ready ??= /* @__PURE__ */ new Map();
            if (room.ready.get(session.identity.id) !== data.invitation) {
              room.ready.set(session.identity.id, data.invitation);
              markViewers(room, changed);
            }
            return null;
          }
          case "list":
            return list(session);
          case "create": {
            const input = roomInput2(data);
            assertUniqueName(session, input.name);
            requireValue(rooms.size < maxRooms, "PILOT_FULL", "O piloto atingiu o limite de salas.");
            const now = Date.now();
            const fields = { ...storeRoomVisual(input), id: randomUUID(), code: newRoomCode(), ownerId: session.identity.id, createdAt: now, updatedAt: now };
            const room = { fields, members: /* @__PURE__ */ new Set(), emptySince: now };
            if (directMode && signOwner) room.authority = signOwner({ action: "room", room: fields }, true);
            persistRoom(session, fields);
            rooms.set(fields.id, room);
            roomsByCode.set(fields.code, room);
            if (data.join === false) {
              session.knownRooms.add(fields.id);
              changed.add(session);
            } else join(session, room, changed);
            if (directMode) issueGrant(fields.id, fields.code);
            return roomRecord(room);
          }
          case "lookup":
          case "join": {
            const room = invited ?? invitedRoom(session, data.code);
            if (!session.knownRooms.has(room.fields.id)) {
              if (op === "join") requireValue(room.members.size < room.fields.capacity, "ROOM_FULL", "A sala est\xE1 cheia.");
              persistRoom(session, room.fields);
            }
            if (op === "join") join(session, room, changed);
            else if (!session.knownRooms.has(room.fields.id)) {
              session.knownRooms.add(room.fields.id);
              changed.add(session);
            }
            return roomRecord(room);
          }
          case "leave": {
            requireValue(data.roomId === void 0 || session.joinedRooms.has(data.roomId), "NOT_ALLOWED", "Entre nesta sala primeiro.");
            const roomId = data.roomId ?? session.activeRoomId;
            if (!persistentHost) delegateIfReady(session, roomId);
            leave(session, changed, roomId);
            return null;
          }
          case "focus":
            requireValue(session.joinedRooms.has(data.roomId), "NOT_ALLOWED", "Entre nesta sala primeiro.");
            session.activeRoomId = data.roomId;
            changed.add(session);
            return null;
          case "update": {
            const room = ownedRoom(session, data.id, "alter\xE1-la");
            const input = roomInput2({ ...data.input, capacity: data.input?.capacity ?? room.fields.capacity });
            assertUniqueName(session, input.name, room.fields.id);
            requireValue(input.capacity >= room.members.size, "INVALID_CAPACITY", "A capacidade deve comportar quem j\xE1 entrou.");
            const signed = data.ownerAuthority;
            const fields = { ...room.fields, ...storeRoomVisual(input, room.fields.visual), updatedAt: signed?.room?.updatedAt ?? Math.max(Date.now(), room.fields.updatedAt + 1) };
            let nextAuthority = room.authority;
            if (room.authority) {
              const next = !session.grant && signOwner ? signOwner({ action: "room", room: fields }) : signed;
              requireValue(next?.action === "room" && fields.updatedAt > room.fields.updatedAt && fields.updatedAt <= Date.now() + 6e4 && authority2.valid(next, room.authority.publicKey) && authority2.canonical(next.room) === authority2.canonical(fields), "NOT_ALLOWED", "A altera\xE7\xE3o precisa da assinatura de quem criou a sala.");
              nextAuthority = next;
            }
            persistRoom(session, fields);
            room.authority = nextAuthority;
            room.fields = fields;
            markViewers(room, changed);
            return roomRecord(room);
          }
          case "remove": {
            const room = ownedRoom(session, data.id, "exclu\xED-la");
            if (directMode) {
              if (room.authority) {
                const record2 = !session.grant && signOwner ? signOwner({ action: "delete", roomId: room.fields.id, ownerId: room.fields.ownerId, createdAt: room.fields.createdAt, deletedAt: Date.now() }) : data.ownerAuthority;
                requireValue(record2?.action === "delete" && record2.roomId === room.fields.id && record2.ownerId === room.fields.ownerId && record2.createdAt === room.fields.createdAt && authority2.valid(record2, room.authority.publicKey), "NOT_ALLOWED", "A exclus\xE3o precisa da assinatura de quem criou a sala.");
                onDeleted?.(record2);
                for (const peer of sessions.values()) if (peer.knownRooms.has(room.fields.id)) send2(peer.socket, { event: "roomDeleted", data: record2 });
              }
            }
            persistRoom(session, room.fields, true);
            removeRoom(room, changed);
            return null;
          }
          case "roomAsset": {
            const room = rooms.get(data.roomId), id = data.assetId;
            requireValue(room && session.knownRooms.has(data.roomId) && typeof id === "string" && [room.fields.visual?.imageId, room.fields.visual?.bannerId].includes(id) && roomAssets.has(id), "NOT_ALLOWED", "Esta imagem n\xE3o est\xE1 dispon\xEDvel nesta sala.");
            return roomAssets.get(id);
          }
          case "name": {
            Object.assign(session.identity, identityName(data.name));
            for (const id of session.joinedRooms) markViewers(rooms.get(id), changed);
            changed.add(session);
            return session.identity;
          }
          case "avatar": {
            setAvatar(session, data.avatarUrl);
            for (const id of session.joinedRooms) markViewers(rooms.get(id), changed);
            changed.add(session);
            return session.identity;
          }
          case "avatarAsset": {
            const id = data.avatarId;
            requireValue(typeof id === "string" && avatars.has(id) && (session.identity.avatarId === id || list(session).some((room) => room.members.some((member) => member.avatarId === id))), "NOT_ALLOWED", "Esta foto n\xE3o est\xE1 dispon\xEDvel nesta sala.");
            send2(session.socket, { event: "avatar", data: { id, avatarUrl: avatars.get(id) } });
            session.sentAvatars.add(id);
            return null;
          }
          case "sharing": {
            const room = rooms.get(data.roomId ?? session.activeRoomId);
            requireValue(room && room.members.has(session), "NOT_ALLOWED", "Entre em uma sala para compartilhar.");
            const camera = data.kind === "camera";
            requireValue(data.kind === void 0 || data.kind === "screen" || camera, "INVALID_SHARING", "O tipo do compartilhamento \xE9 inv\xE1lido.");
            requireValue(typeof data.sharing === "boolean", "INVALID_SHARING", "O estado do compartilhamento \xE9 inv\xE1lido.");
            if (data.sharing) {
              const { sourceName, streamId } = data;
              requireValue(typeof streamId === "string" && streamId.trim() && validText(streamId, 128) && (sourceName == null || validText(sourceName, 160)), "INVALID_SHARING", "Os dados do compartilhamento s\xE3o inv\xE1lidos.");
              const previous = session.media.get(room.fields.id) ?? {};
              session.media.set(room.fields.id, camera ? { ...previous, cameraSharing: true, cameraStreamId: streamId } : { ...previous, sharing: true, sourceName: sourceName || void 0, streamId });
            } else {
              const previous = { ...session.media.get(room.fields.id) };
              if (camera) {
                previous.cameraSharing = false;
                delete previous.cameraStreamId;
              } else {
                previous.sharing = false;
                delete previous.sourceName;
                delete previous.streamId;
              }
              session.media.set(room.fields.id, previous);
            }
            markViewers(room, changed);
            return null;
          }
          case "ping":
            return null;
          default:
            throw new PilotError("UNKNOWN_OPERATION", "A opera\xE7\xE3o solicitada \xE9 desconhecida.");
        }
      }
      function prepareSignal(session, { roomId, target, kind, payload }) {
        roomId ??= session.activeRoomId;
        const room = rooms.get(roomId);
        requireValue(room && room.members.has(session), "NOT_ALLOWED", "O sinal deve pertencer a uma sala em que voc\xEA entrou.");
        const peer = [...room.members].find((member) => member !== session && member.identity.id === target && member.socket?.readyState === WebSocket2.OPEN);
        requireValue(peer, "NOT_ALLOWED", "O participante precisa estar na mesma sala.");
        const data = { roomId, from: session.identity.id, connectionId: session.connectionId, kind, payload: signalPayload(kind, payload) };
        return () => send2(peer.socket, { event: "signal", data });
      }
      function issueGrant(roomId, code) {
        let grant = grants.get(roomId);
        if (!grant || grant.expiresAt <= Date.now()) {
          grant = { roomId, code, token: randomBytes2(32).toString("base64url"), expiresAt: Date.now() + 864e5 };
          grants.set(roomId, grant);
          rooms.get(roomId)?.ready?.clear();
        }
        return grant;
      }
      if (replica) {
        const { state, peerId, assets, avatarAssets } = replica;
        const { ownerId, id, code, createdAt, updatedAt } = state.room;
        const fields = { ...roomInput2(state.room), ownerId, id, code, createdAt, updatedAt };
        const room = { fields, members: /* @__PURE__ */ new Set(), emptySince: null, ownerTokenHash: state.ownerTokenHash, coordinatorId: peerId, term: state.term + 1, authority: state.authority, knownMembers: new Map(state.members.map((m) => [m.tokenHash, m])), admissions: new Map(state.members.filter((m) => m.admission).map((m) => [m.tokenHash, m.admission])) };
        rooms.set(id, room);
        roomsByCode.set(code, room);
        grants.set(id, state.grant);
        replica.claims = /* @__PURE__ */ new Map([[state.ownerTokenHash, { identity: { id: ownerId, color: "gold" } }]]);
        for (const member of state.members) {
          const candidate = member.identity;
          const identity = { id: candidate.id, ...identityName(candidate.name), color: "gold" };
          if (typeof candidate.avatarId === "string" && /^[a-f0-9]{64}$/.test(candidate.avatarId)) identity.avatarId = candidate.avatarId;
          replica.claims.set(member.tokenHash, { identity });
          if (replica.durable || identity.id === state.coordinatorId) continue;
          const media = {};
          for (const key of ["sharing", "cameraSharing"]) if (typeof member.media[key] === "boolean") media[key] = member.media[key];
          for (const key of ["streamId", "cameraStreamId", "sourceName"]) if (validText(member.media[key], key === "sourceName" ? 160 : 128)) media[key] = member.media[key];
          room.members.add({ identity, connectionId: member.connectionId, tokenHash: member.tokenHash, publicKey: member.publicKey, media: /* @__PURE__ */ new Map([[id, media]]), ghost: true });
        }
        for (const [assetId, data] of Object.entries(assets)) roomAssets.set(assetId, data);
        for (const [assetId, data] of Object.entries(avatarAssets)) avatars.set(assetId, data);
        ghostTimer = setTimeout(() => {
          const changed = /* @__PURE__ */ new Set();
          for (const member of room.members) if (member.ghost) {
            room.members.delete(member);
            markViewers(room, changed);
          }
          if (!room.members.size) room.emptySince = Date.now();
          if (changed.size) {
            revision++;
            broadcast(changed);
          }
        }, 15e3);
        ghostTimer.unref();
      }
      wss.on("connection", (socket) => {
        let session;
        let malformed = 0;
        const limitRequest = rateLimit(256, 48);
        const deadline = setTimeout(() => socket.terminate(), authTimeout);
        const expiry = socket.directGrant && !socket.directGrant.membershipProof && setTimeout(() => socket.terminate(), Math.max(1, socket.directGrant.expiresAt - Date.now()));
        socket.admissionExpiry = expiry;
        deadline.unref();
        socket.alive = true;
        socket.on("pong", () => {
          socket.alive = true;
        });
        socket.on("error", () => {
        });
        socket.on("close", () => {
          clearTimeout(expiry);
          clearTimeout(deadline);
          if (session?.socket !== socket) return;
          const changed = /* @__PURE__ */ new Set();
          if (!persistentHost) for (const id of session.joinedRooms) delegateIfReady(session, id);
          detach(session, changed);
          if (changed.size) {
            revision++;
            broadcast(changed);
          }
        });
        async function reconcileMembership(room) {
          try {
            await beforeMembership(room.fields.id);
          } catch {
            throw new PilotError("NOT_FOUND", "Esta sala n\xE3o est\xE1 mais dispon\xEDvel.");
          }
        }
        function checkMembership(room, grant) {
          requireValue(
            !closing && socket.readyState === WebSocket2.OPEN && rooms.get(room.fields.id) === room,
            "NOT_FOUND",
            "Esta sala n\xE3o est\xE1 mais dispon\xEDvel."
          );
          requireValue(!grant || validGrant(grant), "UNAUTHORIZED", "Convite encerrado.");
          checkMoved(room);
          checkCoordinator(room);
        }
        async function receive(raw, isBinary) {
          if (session && session.socket !== socket || socket.readyState !== WebSocket2.OPEN) return;
          let id = null;
          let op;
          try {
            requireValue(limitRequest(), "RATE_LIMITED", "Muitas mensagens em pouco tempo.");
            let request;
            if (!isBinary) {
              try {
                request = JSON.parse(raw.toString());
              } catch {
              }
            }
            if (typeof request?.id === "string" && /^[a-zA-Z0-9._:-]{1,64}$/.test(request.id)) id = request.id;
            requireValue(id && typeof request.op === "string" && request.op.length <= 24 && record(request.data), "INVALID_REQUEST", "A mensagem do piloto \xE9 inv\xE1lida.");
            op = request.op;
            const { data } = request;
            const changed = /* @__PURE__ */ new Set();
            let result = null;
            let forward;
            if (op === "hello") {
              requireValue(!session, "INVALID_REQUEST", "Esta conex\xE3o j\xE1 foi autenticada.");
              const grant = socket.directGrant;
              if (beforeMembership && grant && succession2.token(data.resumeToken) && validGrant(grant) && validText(data.key, 256) && timingSafeEqual2(digest(grant.token), digest(data.key))) {
                const prior = sessions.get(data.resumeToken);
                const priorSocket = prior?.socket;
                const room = rooms.get(grant.roomId);
                const tokenHash = succession2.hash(data.resumeToken);
                const claim = replica?.claims.get(tokenHash) ?? room?.knownMembers?.get(tokenHash);
                const restoresGhost = claim && [...room?.members ?? []].some((member) => member.ghost && (member.identity.id === claim.identity.id || member.identity.id === prior?.identity.id));
                const rejoinedRooms = priorSocket ? prior.joinedRooms : prior?.lastRoomIds;
                if (room && (restoresGhost || data.rejoin === true && rejoinedRooms?.has(grant.roomId))) {
                  await reconcileMembership(room);
                  checkMembership(room, grant);
                  requireValue(
                    sessions.get(data.resumeToken) === prior && prior?.socket === priorSocket,
                    "UNAUTHORIZED",
                    "Esta sess\xE3o foi retomada em outra conex\xE3o."
                  );
                }
              }
              session = authenticate(socket, data, changed);
              clearTimeout(deadline);
              revision++;
              result = { identity: session.identity, resumeToken: session.token, iceServers: configuredIce, capabilities: { roomVisuals: true }, ...snapshot(session) };
            } else {
              requireValue(session, "UNAUTHORIZED", "Conecte-se com a chave de acesso do piloto.");
              requireValue(!session.grant || validGrant(session.grant), "UNAUTHORIZED", "Convite encerrado.");
              let invited;
              if (beforeMembership && op === "join") {
                invited = invitedRoom(session, data.code);
                if (!session.joinedRooms.has(invited.fields.id)) {
                  const grant = session.grant;
                  await reconcileMembership(invited);
                  checkMembership(invited, grant);
                  requireValue(
                    session.socket === socket && sessions.get(session.token) === session && session.grant === grant,
                    "UNAUTHORIZED",
                    "Esta sess\xE3o foi retomada em outra conex\xE3o."
                  );
                }
              }
              if (op === "signal") forward = prepareSignal(session, data);
              else result = applyRequest(session, op, data, changed, invited);
              if (changed.size) revision++;
            }
            sendAvatars(session);
            send2(socket, { id, ok: true, result });
            broadcast(changed);
            if (forward) forward();
          } catch (error) {
            const referencedAssets = new Set([...rooms.values()].flatMap((room) => [room.fields.visual?.imageId, room.fields.visual?.bannerId]));
            for (const asset of roomAssets.keys()) if (!referencedAssets.has(asset)) roomAssets.delete(asset);
            const pilotError = error instanceof PilotError ? error : new PilotError("INTERNAL_ERROR", "N\xE3o foi poss\xEDvel concluir a opera\xE7\xE3o.");
            send2(socket, { id, ok: false, error: { code: pilotError.code, message: pilotError.message, redirectInvitation: pilotError.redirectInvitation } });
            if (pilotError.code === "INVALID_REQUEST" && ++malformed >= 4) socket.close(1008, "Mensagens inv\xE1lidas");
            if (pilotError.code === "RATE_LIMITED" && id === null) socket.close(1008, "Limite de mensagens");
            if (pilotError.code === "UNAUTHORIZED" && op === "hello") socket.close(1008, "Acesso recusado");
          }
        }
        let tail = Promise.resolve(), pendingFrames = 0, pendingBytes = 0;
        socket.on("message", (raw, isBinary) => {
          if (socket.readyState !== WebSocket2.OPEN) return;
          if (pendingFrames >= 256 || pendingBytes + raw.length > maxBufferedBytes) {
            socket.close(1008, "Limite de mensagens");
            return;
          }
          pendingFrames++;
          pendingBytes += raw.length;
          tail = tail.then(() => receive(raw, isBinary)).catch(() => socket.terminate()).finally(() => {
            pendingFrames--;
            pendingBytes -= raw.length;
          });
        });
      });
      let heartbeat;
      function sweep() {
        for (const socket of wss.clients) {
          if (!socket.alive) socket.terminate();
          else if (socket.readyState === WebSocket2.OPEN) {
            socket.alive = false;
            socket.ping();
          }
        }
        const now = Date.now();
        for (const [token, session] of sessions) {
          if (!session.socket && session.expiresAt <= now) sessions.delete(token);
        }
        collectAvatars();
        const changed = /* @__PURE__ */ new Set();
        for (const room of rooms.values()) {
          if (!persistentHost && !storagePath && !replica?.durable && room.emptySince !== null && now - room.emptySince >= retention) removeRoom(room, changed);
        }
        if (changed.size) {
          revision++;
          broadcast(changed);
        }
      }
      let started;
      let closing;
      if (replica) {
        heartbeat = setInterval(sweep, heartbeatInterval);
        heartbeat.unref();
      }
      return {
        importOwnedLegacy(saved, proofs) {
          if (rooms.size || sessions.size || !storagePath) return;
          requireValue(saved?.version === 1 && Array.isArray(saved.rooms) && Array.isArray(saved.identities) && record(saved.assets), "INVALID_REQUEST", "Arquivo legado inv\xE1lido.");
          const matches = proofs.filter(succession2.token).map((proof) => ({ proof, identity: saved.identities.find((value) => value.tokenHash === succession2.hash(proof)) })).filter((value) => value.identity);
          matches.sort((a, b) => saved.rooms.filter((room) => room.ownerId === b.identity.id).length - saved.rooms.filter((room) => room.ownerId === a.identity.id).length);
          const chosen = matches[0];
          if (!chosen) return;
          const fields = saved.rooms.filter((room) => room.ownerId === chosen.identity.id);
          if (!fields.length) return;
          requireValue(fields.length <= 32, "INVALID_REQUEST", "H\xE1 salas demais para migrar.");
          const assets = {};
          for (const room of fields) {
            roomInput2(room);
            roomCode(room.code);
            requireValue(typeof room.id === "string" && Number.isSafeInteger(room.createdAt) && Number.isSafeInteger(room.updatedAt), "INVALID_REQUEST", "Sala legada inv\xE1lida.");
            for (const key of ["image", "banner"]) {
              const id = room.visual?.[key + "Id"];
              if (id) {
                roomVisual({ [key]: saved.assets[id] });
                requireValue(succession2.hash(saved.assets[id]) === id, "INVALID_VISUAL", "Imagem inv\xE1lida.");
                assets[id] = saved.assets[id];
              }
            }
          }
          const identity = { id: chosen.identity.id, knownRooms: fields.map((room) => room.id) };
          const snapshot2 = { version: 1, rooms: fields, assets, identities: [{ tokenHash: succession2.hash(chosen.proof), ...identity }] };
          const { atomic } = require_peer_store();
          atomic(storagePath, snapshot2);
          savedIdentities = /* @__PURE__ */ new Map([[succession2.hash(chosen.proof), identity]]);
          for (const fields2 of snapshot2.rooms) {
            const room = { fields: fields2, members: /* @__PURE__ */ new Set(), emptySince: null };
            rooms.set(fields2.id, room);
            roomsByCode.set(fields2.code, room);
          }
          for (const [id, data] of Object.entries(assets)) roomAssets.set(id, data);
          return { resumeToken: chosen.proof, roomCount: fields.length };
        },
        hasRoom: (id) => rooms.has(id),
        adoptAdmissions(state) {
          const room = rooms.get(state.roomId);
          if (!room) return;
          room.knownMembers ??= /* @__PURE__ */ new Map();
          room.admissions ??= /* @__PURE__ */ new Map();
          for (const m of state.members) if (m.admission) {
            if (!room.knownMembers.has(m.tokenHash)) room.knownMembers.set(m.tokenHash, m);
            room.admissions.set(m.tokenHash, m.admission);
          }
        },
        activeMembers: (id) => [...rooms.get(id)?.members ?? []].filter((member) => member.socket?.readyState === WebSocket2.OPEN).length,
        isServing: (id) => {
          const room = rooms.get(id);
          return !!room && !room.delegated && (persistentHost || room.members.size > 0);
        },
        adoptRoomState(state, images) {
          const room = rooms.get(state.roomId);
          if (!room || !room.authority || state.room.updatedAt <= room.fields.updatedAt) return;
          requireValue(authority2.valid(state.authority, room.authority.publicKey) && authority2.canonical(state.authority.room) === authority2.canonical(state.room), "NOT_ALLOWED", "Altera\xE7\xE3o n\xE3o autorizada.");
          room.fields = state.room;
          room.authority = state.authority;
          for (const [id, data] of Object.entries(images.assets)) roomAssets.set(id, data);
          const changed = /* @__PURE__ */ new Set();
          markViewers(room, changed);
          revision++;
          broadcast(changed);
        },
        restoreRoomState(state, supplied) {
          const room = rooms.get(state.roomId);
          if (room && room.fields.ownerId === state.room.ownerId && room.fields.code === state.room.code) {
            const images = replicaAssets(state, supplied?.assets, supplied?.avatars);
            for (const [id, data] of Object.entries(images.assets)) roomAssets.set(id, data);
            for (const [id, data] of Object.entries(images.avatars)) avatars.set(id, data);
            room.fields = state.room;
            room.authority = state.authority;
            room.term = state.term + 1;
            room.knownMembers = new Map(state.members.map((m) => [m.tokenHash, m]));
            grants.set(state.roomId, state.grant);
          }
        },
        forgetRoom(id) {
          const room = rooms.get(id);
          if (!room) return;
          persistRoom({ token: "", knownRooms: [] }, room.fields, true);
          const changed = /* @__PURE__ */ new Set();
          removeRoom(room, changed);
          revision++;
          broadcast(changed);
        },
        replicaAssets,
        validGrant,
        // Internal native rendezvous: never exposed as an owner API or global key.
        roomGrant(roomId, code) {
          const room = rooms.get(roomId);
          if (!directMode || !room || room.delegated || room.fields.code !== code) return;
          return issueGrant(roomId, code);
        },
        allowsReplica(state, self) {
          const local = rooms.get(state.roomId);
          if (!local) return true;
          const owner = [...sessions.values()].find((session) => !session.grant && session.identity.id === local.fields.ownerId);
          const ownerHash = owner && succession2.hash(roomProof(owner, state.roomId));
          return (!!local.delegated || local.members.size === 0) && self.identity.id === local.fields.ownerId && self.tokenHash === ownerHash && local.fields.code === state.room.code && local.fields.createdAt === state.room.createdAt && state.room.ownerId === local.fields.ownerId && state.ownerTokenHash === ownerHash;
        },
        upgradeGuest(request, socket, head, credentials) {
          const grant = directMode && validGrant(credentials);
          if (!grant) {
            socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
            return;
          }
          upgrade(request, socket, head, grant);
        },
        start() {
          if (closing) return Promise.reject(new Error("O piloto foi encerrado."));
          started ??= new Promise((resolve, reject) => {
            server.once("error", reject);
            server.listen(port, host, () => {
              server.off("error", reject);
              heartbeat = setInterval(sweep, heartbeatInterval);
              heartbeat.unref();
              const bound = server.address();
              const urlHost = host.includes(":") ? `[${host}]` : host;
              resolve({ url: `http://${urlHost}:${bound.port}`, port: bound.port });
            });
          });
          return started;
        },
        close() {
          closing ??= (async () => {
            await started?.catch(() => {
            });
            clearTimeout(ghostTimer);
            clearInterval(heartbeat);
            for (const socket of wss.clients) socket.terminate();
            const closed = new Promise((resolve) => wss.close(resolve));
            if (server.listening) {
              const stopped = new Promise((resolve) => server.close(resolve));
              server.closeAllConnections();
              await stopped;
            }
            await closed;
          })();
          return closing;
        }
      };
    }
    module2.exports = { createPilotServer: createPilotServer2, normalizeIceServers, roomInput: roomInput2 };
  }
});

// pilot/direct-identity.cjs
var require_direct_identity = __commonJS({
  "pilot/direct-identity.cjs"(exports2, module2) {
    "use strict";
    var { generateKeyPairSync, createPrivateKey, randomBytes: randomBytes2, randomUUID, sign, X509Certificate } = require("node:crypto");
    var fs2 = require("node:fs");
    var path2 = require("node:path");
    function der(tag, ...parts) {
      const value = Buffer.concat(parts);
      const n = value.length;
      const length = n < 128 ? [n] : n < 256 ? [129, n] : [130, n >> 8, n & 255];
      return Buffer.concat([Buffer.from([tag, ...length]), value]);
    }
    function timestamp(date) {
      const digits = date.toISOString().slice(0, 19).replace(/[-:T]/g, "") + "Z";
      return der(24, Buffer.from(digits, "ascii"));
    }
    function createIdentity() {
      const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
      const ecdsaWithSHA256 = Buffer.from("300a06082a8648ce3d040302", "hex");
      const commonName = Buffer.from("0603550403", "hex");
      const name = der(48, der(49, der(48, commonName, der(12, Buffer.from("OLeaf Direct")))));
      const now = /* @__PURE__ */ new Date(), until = new Date(now);
      until.setUTCFullYear(now.getUTCFullYear() + 10);
      const serial = randomBytes2(16);
      serial[0] = serial[0] & 127 || 1;
      const certificate = der(
        48,
        der(2, serial),
        ecdsaWithSHA256,
        name,
        der(48, timestamp(new Date(now.getTime() - 864e5)), timestamp(until)),
        name,
        publicKey.export({ type: "spki", format: "der" })
      );
      const signature = sign("sha256", certificate, privateKey);
      const x509 = new X509Certificate(der(48, certificate, ecdsaWithSHA256, der(3, Buffer.from([0]), signature)));
      return {
        accessKey: randomBytes2(32).toString("base64url"),
        cert: x509.toString(),
        key: privateKey.export({ type: "pkcs8", format: "pem" }),
        fingerprint: x509.fingerprint256.replaceAll(":", "").toLowerCase()
      };
    }
    function loadIdentity2(profilePath) {
      const file = path2.join(profilePath, "direct-identity-v1.json");
      function read() {
        const identity2 = JSON.parse(fs2.readFileSync(file, "utf8"));
        const cert = new X509Certificate(identity2.cert);
        if (!/^[A-Za-z0-9_-]{43}$/.test(identity2.accessKey) || !cert.checkPrivateKey(createPrivateKey(identity2.key)) || cert.fingerprint256.replaceAll(":", "").toLowerCase() !== identity2.fingerprint) {
          throw new Error("Identidade direta inv\xE1lida.");
        }
        return identity2;
      }
      try {
        return read();
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      fs2.mkdirSync(profilePath, { recursive: true, mode: 448 });
      const identity = createIdentity();
      const temporary = file + "." + randomUUID() + ".tmp";
      fs2.writeFileSync(temporary, JSON.stringify(identity), { flag: "wx", mode: 384, flush: true });
      try {
        try {
          fs2.linkSync(temporary, file);
        } catch (error) {
          if (error.code === "EEXIST") return read();
          throw error;
        }
        return identity;
      } finally {
        fs2.unlinkSync(temporary);
      }
    }
    module2.exports = { createIdentity, loadIdentity: loadIdentity2 };
  }
});

// pilot/room-image-sources.cjs
var require_room_image_sources = __commonJS({
  "pilot/room-image-sources.cjs"(exports2, module2) {
    "use strict";
    var fs2 = require("node:fs");
    var path2 = require("node:path");
    var { createHash: createHash2 } = require("node:crypto");
    var { atomic } = require_peer_store();
    var maxSource = 512 * 1024;
    var maxCrop = 77e3;
    var maxRecords = 64;
    var maxBytes = 12 * 1024 * 1024;
    var invalid = () => new Error("Imagem ou enquadramento inv\xE1lido.");
    function validImage(value, limit) {
      if (typeof value !== "string" || value.length > limit) return false;
      const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
      if (!match || match[2].length % 4 !== 0) return false;
      const bytes = Buffer.from(match[2], "base64");
      if (bytes.toString("base64") !== match[2]) return false;
      if (match[1] === "jpeg") return bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
      if (match[1] === "png") return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      return bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    }
    function validFraming(value) {
      return !!value && typeof value === "object" && ["x", "y", "zoom"].every((key) => typeof value[key] === "number" && Number.isFinite(value[key])) && value.x >= 0 && value.x <= 1 && value.y >= 0 && value.y <= 1 && value.zoom >= 1 && value.zoom <= 4;
    }
    var hash = (crop) => createHash2("sha256").update(crop).digest("hex");
    var imageSource = (record) => ({ source: record.source, framing: { x: record.framing.x, y: record.framing.y, zoom: record.framing.zoom } });
    function createRoomImageSourceStore2(profile) {
      const file = path2.join(profile, "room-image-sources-v1.json");
      let records = [], loadError;
      try {
        if (fs2.statSync(file).size > maxBytes) throw invalid();
        const saved = JSON.parse(fs2.readFileSync(file, "utf8"));
        if (saved?.version !== 1 || !Array.isArray(saved.records) || saved.records.length > maxRecords) throw invalid();
        const seen = /* @__PURE__ */ new Set();
        for (const record of saved.records) {
          if (!record || typeof record.hash !== "string" || !/^[a-f0-9]{64}$/.test(record.hash) || seen.has(record.hash) || !validImage(record.source, maxSource) || !validFraming(record.framing)) throw invalid();
          seen.add(record.hash);
        }
        records = saved.records.map((record) => ({ hash: record.hash, ...imageSource(record) }));
      } catch (error) {
        if (error.code !== "ENOENT") loadError = new Error("O cache local de imagens est\xE1 inv\xE1lido ou indispon\xEDvel. O arquivo foi preservado.", { cause: error });
      }
      return {
        read(crop) {
          if (loadError || !validImage(crop, maxCrop)) return null;
          const key = hash(crop), record = records.find((record2) => record2.hash === key);
          return record ? imageSource(record) : null;
        },
        save(input) {
          if (loadError) throw loadError;
          if (!input || !validImage(input.crop, maxCrop) || !validImage(input.source, maxSource) || !validFraming(input.framing)) throw invalid();
          const key = hash(input.crop), next = records.filter((record) => record.hash !== key);
          next.push({ hash: key, ...imageSource(input) });
          while (next.length > maxRecords || Buffer.byteLength(JSON.stringify({ version: 1, records: next })) > maxBytes) next.shift();
          atomic(file, { version: 1, records: next });
          records = next;
        }
      };
    }
    module2.exports = { createRoomImageSourceStore: createRoomImageSourceStore2 };
  }
});

// pilot/peer-tunnel.cjs
var require_peer_tunnel = __commonJS({
  "pilot/peer-tunnel.cjs"(exports2, module2) {
    "use strict";
    var http2 = require("node:http");
    var { Duplex } = require("node:stream");
    var { randomBytes: randomBytes2, timingSafeEqual: timingSafeEqual2 } = require("node:crypto");
    var { once: once2 } = require("node:events");
    var { WebSocket: WebSocket2, WebSocketServer: WebSocketServer2 } = require_ws();
    var limit = 2 * 1024 * 1024;
    var chunkSize = 32 * 1024;
    var validId = (id) => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
    function metadata(value) {
      if (!value || value.v !== 1) return;
      if (value.kind === "identity") return { v: 1, kind: "identity" };
      if (value.kind === "room" && typeof value.code === "string" && /^[A-HJ-NP-Z2-9]{8}$/.test(value.code)) return { v: 1, kind: "room", code: value.code };
    }
    function failure(reason) {
      return Object.assign(new Error(reason === "peer-unavailable" ? "[peer-unavailable] Ningu\xE9m est\xE1 dispon\xEDvel nesse c\xF3digo." : "O encontro P2P n\xE3o ficou dispon\xEDvel. Tente novamente."), { code: reason === "peer-unavailable" ? "PEER_UNAVAILABLE" : reason === "timeout" ? "PEER_TIMEOUT" : "PEER_NETWORK" });
    }
    function createPeerTunnel2({ accept }) {
      const key = randomBytes2(32).toString("base64url"), streams = /* @__PURE__ */ new Map();
      let browser, starting, server, wss, stopped = false;
      function send2(frame) {
        if (!browser || browser.readyState !== WebSocket2.OPEN || browser.bufferedAmount > limit) return false;
        browser.send(JSON.stringify(frame));
        return true;
      }
      function closeStream(id, error, notify = true) {
        const entry = streams.get(id);
        if (!entry) return;
        streams.delete(id);
        clearTimeout(entry.timer);
        clearTimeout(entry.idle);
        entry.cleanup?.();
        if (notify) send2({ op: "end", id });
        entry.reject?.(error ?? failure("network"));
        entry.socket.destroy(error);
      }
      function add(id, ready) {
        if (streams.size >= 64 || streams.has(id)) throw failure("network");
        const socket = new Duplex({
          highWaterMark: 64 * 1024,
          allowHalfOpen: false,
          read() {
          },
          write(data, _encoding, callback) {
            const item = streams.get(id);
            if (!item?.ready || socket.writableLength > limit) return callback(failure("network"));
            item.idle?.refresh();
            for (let offset = 0; offset < data.length; offset += chunkSize) if (!send2({ op: "data", id, data: data.subarray(offset, offset + chunkSize).toString("base64") })) return callback(failure("network"));
            callback();
          },
          final(callback) {
            send2({ op: "end", id });
            callback();
          },
          destroy(error, callback) {
            const entry2 = streams.get(id);
            if (entry2) {
              streams.delete(id);
              clearTimeout(entry2.timer);
              clearTimeout(entry2.idle);
              entry2.cleanup?.();
              entry2.reject?.(error ?? failure("network"));
              send2({ op: "end", id });
            }
            callback(error);
          }
        });
        socket.on("error", () => {
        });
        const entry = { socket, ready };
        entry.idle = setTimeout(() => closeStream(id, failure("timeout")), 6e4);
        entry.idle.unref();
        streams.set(id, entry);
        return entry;
      }
      function disconnect() {
        browser = void 0;
        for (const id of [...streams.keys()]) closeStream(id, failure("network"), false);
      }
      function attach(ws) {
        ws.on("error", () => {
        });
        let authenticated = false;
        const authTimer = setTimeout(() => ws.terminate(), 3e3);
        ws.on("message", (raw, binary) => {
          try {
            if (binary) throw Error();
            const frame = JSON.parse(raw);
            if (!authenticated) {
              if (frame.op !== "hello" || typeof frame.key !== "string" || Buffer.byteLength(frame.key) !== Buffer.byteLength(key) || !timingSafeEqual2(Buffer.from(frame.key), Buffer.from(key)) || browser) throw Error();
              authenticated = true;
              clearTimeout(authTimer);
              browser = ws;
              send2({ op: "welcome" });
              return;
            }
            if (!validId(frame.id)) throw Error();
            if (frame.op === "accept") {
              const meta = metadata(frame.metadata);
              if (!meta) throw Error();
              const entry = add(frame.id, true);
              if (accept(meta, entry.socket) !== true) {
                closeStream(frame.id);
                return;
              }
              send2({ op: "ready", id: frame.id });
              return;
            }
            const item = streams.get(frame.id);
            if (!item) return;
            item.idle?.refresh();
            if (frame.op === "ready") {
              if (!item.ready) {
                item.ready = true;
                clearTimeout(item.timer);
                item.cleanup?.();
                item.cleanup = void 0;
                item.resolve?.(item.socket);
                item.reject = void 0;
                item.resolve = void 0;
              }
              return;
            }
            if (frame.op === "end") {
              closeStream(frame.id, failure(frame.reason), false);
              return;
            }
            if (frame.op !== "data" || !item.ready || typeof frame.data !== "string" || frame.data.length > Math.ceil(chunkSize / 3) * 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(frame.data)) throw Error();
            const data = Buffer.from(frame.data, "base64");
            const buffered = [...streams.values()].reduce((sum, entry) => sum + entry.socket.readableLength + entry.socket.writableLength, 0);
            if (data.length > chunkSize || buffered + data.length > limit) {
              closeStream(frame.id, failure("network"));
              return;
            }
            item.socket.push(data);
          } catch {
            ws.terminate();
          }
        });
        ws.once("close", () => {
          clearTimeout(authTimer);
          if (browser === ws) disconnect();
        });
      }
      async function info() {
        if (stopped) throw failure("network");
        starting ??= (async () => {
          server = http2.createServer((_req, res) => res.writeHead(404).end());
          wss = new WebSocketServer2({ noServer: true, maxPayload: 128 * 1024, perMessageDeflate: false });
          server.on("upgrade", (req, socket, head) => {
            if (req.url !== "/peer-tunnel" || req.headers.host !== "127.0.0.1:" + server.address().port || req.headers.origin && !/^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(req.headers.origin) || wss.clients.size >= 2) {
              socket.destroy();
              return;
            }
            wss.handleUpgrade(req, socket, head, attach);
          });
          const ready = once2(server, "listening");
          server.listen(0, "127.0.0.1");
          await ready;
          return { url: "ws://127.0.0.1:" + server.address().port + "/peer-tunnel", key };
        })();
        return starting;
      }
      async function dial(peerId, rawMetadata, timeout = 12e3, signal) {
        if (stopped || !browser || !/^(?:oleaf-v1-node-[a-f0-9]{64}|oleaf-v1-room-[A-HJ-NP-Z2-9]{8})$/.test(peerId)) throw failure("network");
        signal?.throwIfAborted();
        const meta = metadata(rawMetadata);
        if (!meta) throw failure("network");
        const id = randomBytes2(16).toString("hex"), entry = add(id, false);
        return new Promise((resolve, reject) => {
          entry.resolve = resolve;
          entry.reject = reject;
          entry.timer = setTimeout(() => closeStream(id, failure("timeout")), Math.min(3e4, Math.max(1, timeout)));
          if (signal) {
            const abort = () => closeStream(id, signal.reason ?? failure("network"));
            signal.addEventListener("abort", abort, { once: true });
            entry.cleanup = () => signal.removeEventListener("abort", abort);
          }
          if (!send2({ op: "dial", id, peerId, metadata: meta })) closeStream(id, failure("network"));
        });
      }
      return { info, dial, get active() {
        return !!browser;
      }, get size() {
        return streams.size;
      }, async close() {
        stopped = true;
        browser?.terminate();
        disconnect();
        if (starting) await starting;
        for (const ws of wss?.clients ?? []) ws.terminate();
        wss?.close();
        if (server?.listening) await new Promise((resolve) => server.close(resolve));
      } };
    }
    module2.exports = { createPeerTunnel: createPeerTunnel2 };
  }
});

// pilot/direct-runtime.cjs
var http = require("node:http");
var https = require("node:https");
var tls = require("node:tls");
var path = require("node:path");
var fs = require("node:fs");
var { isIP } = require("node:net");
var { once } = require("node:events");
var { createHash, randomBytes, timingSafeEqual } = require("node:crypto");
var { WebSocket, WebSocketServer } = require_ws();
var { createPilotServer, roomInput } = require_server();
var { loadIdentity } = require_direct_identity();
var { encodeInvite, decodeInvite, getEndpoints, parseAddress } = require_direct_invite();
var succession = require_succession();
var authority = require_room_authority();
var { createPeerStore } = require_peer_store();
var { createRoomImageSourceStore } = require_room_image_sources();
var { createPeerTunnel } = require_peer_tunnel();
var maxPayload = 2 * 1024 * 1024;
var preflightMs = 2500;
var offerQueryMs = 8e3;
var contactsPerBatch = 4;
var headers = { maxHeaderSize: 8192, requestTimeout: 6e3, headersTimeout: 6e3, connectionsCheckingInterval: 1500 };
var unavailable = () => new Error("N\xE3o foi poss\xEDvel alcan\xE7ar a sala. Confira se o anfitri\xE3o est\xE1 com o OLeaf aberto e se o endere\xE7o e a porta s\xE3o acess\xEDveis.");
function listen(server, host, port) {
  const ready = once(server, "listening");
  server.listen({ host, port });
  return ready.then(() => server.address().port);
}
function rejectUpgrade(socket) {
  socket.destroy();
}
function send(socket, data) {
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > 2 * 1024 * 1024) {
    socket.terminate();
    return;
  }
  socket.send(data, { binary: false }, (err) => {
    if (err) socket.terminate();
  });
}
function guestHeaders(invite) {
  return {
    "x-oleaf-room": invite.roomId,
    "x-oleaf-code": invite.code,
    "x-oleaf-grant": invite.token,
    "x-oleaf-expiry": String(invite.expiresAt)
  };
}
async function startDirectRuntime({ profilePath, host, port = 0, advertisedHosts } = {}) {
  if (!profilePath || host !== void 0 && !isIP(host) || !Number.isInteger(port) || port < 0 || port > 65535 || advertisedHosts !== void 0 && (!Array.isArray(advertisedHosts) || !advertisedHosts.every((value) => isIP(value)))) {
    throw new Error("Configura\xE7\xE3o de conex\xE3o direta inv\xE1lida.");
  }
  const identity = loadIdentity(profilePath);
  const oldRooms = path.join(profilePath, "direct-rooms-v1.json");
  if (fs.existsSync(oldRooms)) try {
    fs.copyFileSync(oldRooms, path.join(profilePath, "legacy-salas-direct.pre-050.json"), fs.constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  const store = createPeerStore(profilePath);
  const imageSources = createRoomImageSourceStore(profilePath);
  const pilot = createPilotServer({
    directMode: true,
    persistentHost: true,
    beforeMembership: preflight,
    canAdmitRoom: (id) => !pendingPrimaryClaims.has(id),
    accessKey: identity.accessKey,
    port: 0,
    storagePath: path.join(profilePath, "direct-rooms-v1.json"),
    onCheckpoint(state, proof, assets, avatars, isLocal) {
      if (isLocal) store.remember(state, proof, [], { assets, avatars });
    },
    signOwner: (value, create) => store.signOwner(value, create),
    onDeleted: (record) => acceptDeletion(record, true)
  });
  for (const entry of store.entries()) {
    const updated = store.certifyKnownMember(entry.state.roomId, succession.hash(entry.proof));
    pilot.restoreRoomState((updated ?? entry).state, updated ?? entry);
  }
  for (const tomb of store.deletions()) pilot.forgetRoom(tomb.record.roomId);
  const pendingPrimaryClaims = new Set(store.entries().filter(({ state }) => pilot.hasRoom(state.roomId) && state.members.some((member) => member.identity.id !== state.room.ownerId)).map(({ state }) => state.roomId));
  const local = await pilot.start();
  const sockets = /* @__PURE__ */ new Set(), servers = /* @__PURE__ */ new Set(), routes = /* @__PURE__ */ new Map();
  const standbys = /* @__PURE__ */ new Map(), replicas = /* @__PURE__ */ new Map();
  let tlsListener, bridgeListener, closing, stopped = false, pendingConnections = 0;
  let syncing = false;
  let syncCursor = 0;
  const contactCursors = /* @__PURE__ */ new Map();
  const resumes = /* @__PURE__ */ new Map();
  const preflights = /* @__PURE__ */ new Map(), upstreams = /* @__PURE__ */ new Map();
  const legacyEligibility = /* @__PURE__ */ new Map();
  const seenRequests = /* @__PURE__ */ new Map();
  const virtualServers = /* @__PURE__ */ new Map();
  const tunnel = createPeerTunnel({ accept: acceptPeerStream });
  function forCode(code) {
    return store.entries().find((entry) => entry.state.room.code === code);
  }
  function admissionFor(entry) {
    return authority.admissionPath(entry.state, authority.memberPublic(entry.proof));
  }
  function replicaSigner(entry) {
    const memberKey = authority.memberKey(entry.proof);
    const original = new Set(entry.state.members.map((m) => m.tokenHash));
    return (value) => {
      if (original.has(value.tokenHash) || value.memberId === entry.state.room.ownerId) return;
      const current = store.get(entry.state.roomId);
      if (current && authority.verifiedPath(admissionFor(current), current.state.authority?.publicKey, current.state.room, current.state.ownerTokenHash)) return authority.seal(value, memberKey);
    };
  }
  async function offer(entry, source, nonce) {
    const { roomId, room } = entry.state, grant = source.roomGrant(roomId, room.code);
    if (!grant) throw unavailable();
    const bound = await ensureTLSListener();
    const invitation = encodeInvite({ v: 1, fingerprint: identity.fingerprint, endpoints: getEndpoints({ ...bound, advertisedHosts }), ...grant });
    const coordinator = authority.seal({ action: "rendezvous", nonce, roomId, code: room.code, fingerprint: identity.fingerprint, at: Date.now() }, authority.memberKey(entry.proof));
    return { invitation, authority: entry.state.authority, coordinator, admission: admissionFor(entry) };
  }
  async function upgradePeer(req, socket, head, scope) {
    const fields = req.headers, roomId = fields["x-oleaf-room"];
    if (scope && roomId !== scope) {
      socket.destroy();
      return;
    }
    const existingProof = fields["x-oleaf-existing-membership"];
    const cached = store.get(roomId), proof = existingProof ?? fields["x-oleaf-membership"];
    const authorized = cached && succession.token(proof) && cached.state.members.some((m) => m.tokenHash === succession.hash(proof));
    let server = replicas.get(roomId)?.pilot ?? pilot;
    const credentials = { roomId, code: fields["x-oleaf-code"], token: fields["x-oleaf-grant"], expiresAt: Number(fields["x-oleaf-expiry"]), membershipProof: proof };
    if (cached && (authorized || server.validGrant(credentials))) {
      try {
        const { available } = await preflight(roomId);
        if (socket.destroyed || !store.get(roomId)) throw unavailable();
        server = replicas.get(roomId)?.pilot ?? pilot;
        if (!server.isServing(roomId) && authorized) {
          if (existingProof !== void 0) throw unavailable();
          if (available.some((peer) => peer.serving) || await liveUpstream(roomId)) throw unavailable();
          server = startReplica(store.get(roomId));
        }
      } catch {
        socket.destroy();
        return;
      }
    }
    if (needsPublicClaim(roomId, server) || existingProof !== void 0 && (!server.isServing(roomId) || !store.get(roomId))) {
      socket.destroy();
      return;
    }
    server.upgradeGuest(req, socket, head, credentials);
  }
  function acceptPeerStream(meta, socket) {
    if (stopped) return false;
    const room = meta.kind === "room" ? forCode(meta.code) : void 0;
    if (meta.kind === "room" && !room) return false;
    const scope = room?.state.roomId, key = scope ?? "identity";
    let server = virtualServers.get(key);
    if (!server) {
      server = https.createServer({ ...headers, key: identity.key, cert: identity.cert, minVersion: "TLSv1.2", handshakeTimeout: 4e3 }, (req, res) => {
        if (!scope) {
          peerState(req, res);
          return;
        }
        if (req.method !== "GET" || req.url !== "/invite" || forCode(meta.code)?.state.roomId !== scope) {
          res.writeHead(404, { Connection: "close" }).end();
          return;
        }
        void (async () => {
          try {
            const nonce = req.headers["x-oleaf-nonce"];
            if (typeof nonce !== "string" || !/^[a-f0-9]{32}$/.test(nonce)) throw Error();
            const result = await rendezvousOffer(scope, nonce);
            const body = JSON.stringify(result);
            res.writeHead(200, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body), Connection: "close" }).end(body);
          } catch {
            res.writeHead(403, { Connection: "close" }).end();
          }
        })();
      });
      server.on("tlsClientError", () => {
      });
      server.on("upgrade", (req, stream, head) => {
        void upgradePeer(req, stream, head, scope).catch(() => stream.destroy());
      });
      virtualServers.set(key, server);
    }
    track(socket);
    server.emit("connection", socket);
    return true;
  }
  function acceptDeletion(record, origin = false) {
    if (!store.remove(record)) return;
    legacyEligibility.delete(record.roomId);
    virtualServers.get(record.roomId)?.close();
    virtualServers.delete(record.roomId);
    if (origin) return;
    pilot.forgetRoom(record.roomId);
    standbys.delete(record.roomId);
    const active = replicas.get(record.roomId);
    replicas.delete(record.roomId);
    if (active) void active.pilot.close();
  }
  function startReplica(entry) {
    const id = entry.state.roomId;
    if (store.deletion(id)) throw Error("Esta sala foi exclu\xEDda por quem a criou.");
    if (replicas.has(id)) return replicas.get(id).pilot;
    const hosted = createPilotServer({
      accessKey: randomBytes(32).toString("base64url"),
      directMode: true,
      persistentHost: true,
      beforeMembership: preflight,
      replica: { state: entry.state, peerId: entry.selfId, assets: entry.assets, avatarAssets: entry.avatars, durable: true, signAdmission: replicaSigner(entry) },
      onCheckpoint(state, _proof, assets, avatars) {
        store.remember(state, entry.proof, [], { assets, avatars });
      },
      onDeleted: (record) => acceptDeletion(record, true)
    });
    const invitation = encodeInvite({ v: 1, fingerprint: identity.fingerprint, endpoints: getEndpoints({ host: host ?? "::", port: store.port, advertisedHosts }), ...entry.state.grant }, { allowExpired: true });
    replicas.set(id, { state: entry.state, self: entry.state.members.find((m) => m.tokenHash === succession.hash(entry.proof)), invitation, pilot: hosted });
    return hosted;
  }
  async function ownContact(entry) {
    const bound = await ensureTLSListener();
    return encodeInvite({ v: 1, fingerprint: identity.fingerprint, endpoints: getEndpoints({ ...bound, advertisedHosts }), ...entry.state.grant }, { allowExpired: true });
  }
  async function peerState(req, res) {
    if (req.method !== "POST" || req.url !== "/room-state") {
      res.writeHead(404, { Connection: "close" }).end();
      return;
    }
    let bytes = 0, chunks = [];
    req.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > 24 * 1024) req.destroy();
      else chunks.push(chunk);
    });
    req.on("end", () => {
      void (async () => {
        try {
          const request = JSON.parse(Buffer.concat(chunks)), { roomId, memberHash, deleted, nonce, at } = request;
          const entry = store.get(roomId), tomb = store.deletion(roomId), claim = entry?.state.members.find((m) => m.tokenHash === memberHash) ?? tomb?.claims.find((m) => m.tokenHash === memberHash);
          const path2 = request.admission, leaf = Array.isArray(path2) ? path2.at(-1) : void 0;
          const room = entry?.state.room ?? { id: roomId, ownerId: tomb?.record.ownerId };
          const certified = leaf?.tokenHash === memberHash && authority.verifiedPath(path2, entry?.state.authority?.publicKey ?? tomb?.record.publicKey, room, entry?.state.ownerTokenHash);
          const signer = certified ? leaf.memberKey : claim?.publicKey;
          if (!signer || path2?.length && !certified || request.target !== identity.fingerprint || typeof nonce !== "string" || nonce.length !== 32 || !Number.isSafeInteger(at) || Math.abs(Date.now() - at) > 3e4 || seenRequests.has(nonce) || !authority.valid(request, signer)) throw Error();
          if (seenRequests.size > 256) seenRequests.delete(seenRequests.keys().next().value);
          seenRequests.set(nonce, at);
          if (deleted) {
            if (deleted.roomId !== roomId) throw Error();
            acceptDeletion(deleted);
          }
          if (certified && entry && !deleted && !claim?.admission) {
            const updated = store.admitPath(roomId, path2);
            (replicas.get(roomId)?.pilot ?? pilot).adoptAdmissions(updated.state);
          }
          if (entry && !deleted && claim && !claim.admission) {
            const upgraded = store.certifyKnownMember(roomId, memberHash);
            if (upgraded) pilot.adoptAdmissions(upgraded.state);
          }
          const wantsOffer = typeof request.offerNonce === "string" && /^[a-f0-9]{32}$/.test(request.offerNonce);
          if (wantsOffer && store.get(roomId)) {
            try {
              await preflight(roomId);
            } catch (error) {
              if (!store.deletion(roomId)) throw error;
            }
          }
          const current = store.get(roomId), gone = store.deletion(roomId), source = replicas.get(roomId)?.pilot ?? pilot;
          const payload = gone ? { deleted: gone.record } : {
            invitation: await ownContact(current),
            term: current.state.term,
            activeMembers: source.activeMembers(roomId),
            serving: source.isServing(roomId),
            needsPublicClaim: needsPublicClaim(roomId, source),
            ...request.needAdmission ? { recipientAdmission: authority.admissionPath(current.state, signer) } : {},
            ...request.view === "routes" ? {} : { state: current.state, assets: current.assets, avatars: current.avatars }
          };
          if (wantsOffer && payload.serving && !payload.needsPublicClaim) payload.offer = await offer(current, source, request.offerNonce);
          const text = JSON.stringify(payload);
          res.writeHead(200, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text), Connection: "close" }).end(text);
        } catch {
          res.writeHead(403, { Connection: "close" }).end();
        }
      })();
    });
  }
  function track(socket) {
    sockets.add(socket);
    socket.on("error", () => {
    });
    socket.once("close", () => sockets.delete(socket));
  }
  function manage(server) {
    servers.add(server);
    server.maxConnections = 48;
    server.on("connection", track);
    return server;
  }
  function running() {
    if (stopped) throw new Error("A conex\xE3o direta foi encerrada.");
  }
  function ensureTLSListener() {
    running();
    tlsListener ??= (async () => {
      const server = manage(https.createServer(
        { ...headers, key: identity.key, cert: identity.cert, minVersion: "TLSv1.2", handshakeTimeout: 4e3 },
        peerState
      ));
      server.on("upgrade", (req, socket, head) => {
        void upgradePeer(req, socket, head).catch(() => socket.destroy());
      });
      let listenHost = host ?? "::";
      let bound;
      try {
        bound = await listen(server, listenHost, port || store.port || 0);
      } catch (error) {
        if (error.code === "EADDRINUSE" && !port) {
          bound = await listen(server, listenHost, 0);
        } else {
          if (host || !["EAFNOSUPPORT", "EADDRNOTAVAIL"].includes(error.code)) throw error;
          running();
          listenHost = "0.0.0.0";
          bound = await listen(server, listenHost, port || store.port || 0);
        }
      }
      store.setPort(bound);
      return { host: listenHost, port: bound };
    })().catch((error) => {
      tlsListener = void 0;
      throw error;
    });
    return tlsListener;
  }
  async function pin(endpoint, fingerprint, timeout, signal) {
    running();
    signal?.throwIfAborted();
    const deadline = performance.now() + timeout;
    const stream = endpoint.peerId ? await tunnel.dial(endpoint.peerId, { v: 1, kind: "identity" }, timeout, signal) : void 0;
    const socket = tls.connect({ ...endpoint, ...stream ? { socket: stream } : {}, minVersion: "TLSv1.2", rejectUnauthorized: false });
    track(socket);
    if (signal) {
      const abort = () => socket.destroy();
      signal.addEventListener("abort", abort, { once: true });
      socket.once("close", () => signal.removeEventListener("abort", abort));
    }
    const timer = setTimeout(() => socket.destroy(unavailable()), Math.max(1, deadline - performance.now()));
    try {
      const secure = new Promise((resolve, reject) => {
        function cleanup() {
          socket.off("secureConnect", ready);
          socket.off("close", closed);
          socket.off("error", failed);
        }
        function ready() {
          cleanup();
          resolve();
        }
        function closed() {
          cleanup();
          reject(unavailable());
        }
        function failed(error) {
          cleanup();
          reject(error);
        }
        socket.once("secureConnect", ready);
        socket.once("close", closed);
        socket.once("error", failed);
      });
      await secure;
      const raw = socket.getPeerCertificate().raw;
      if (!raw || !timingSafeEqual(createHash("sha256").update(raw).digest(), Buffer.from(fingerprint, "hex"))) {
        throw new Error("A identidade TLS do anfitri\xE3o difere da indicada no convite.");
      }
      running();
      return socket;
    } catch (error) {
      socket.destroy();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
  async function openRemote(invite, signal, membershipProof, internetOnly = false, deadline = Infinity, existingOnly = false, preferred) {
    if (invite.fingerprint === identity.fingerprint && tlsListener) {
      const bound = await tlsListener;
      const host2 = bound.host === "::" ? "::1" : bound.host === "0.0.0.0" ? "127.0.0.1" : bound.host;
      invite = { ...invite, endpoints: [{ host: host2, port: bound.port }] };
    }
    const internet = tunnel.active && invite.fingerprint !== identity.fingerprint;
    const remotePeer = invite.fingerprint !== identity.fingerprint;
    const endpoints = [...internet ? [{ peerId: "oleaf-v1-node-" + invite.fingerprint }] : [], ...internetOnly && remotePeer ? [] : invite.endpoints];
    if (preferred) {
      const i = endpoints.findIndex((e) => e.peerId === preferred.peerId && e.host === preferred.host && e.port === preferred.port);
      if (i > 0) endpoints.unshift(endpoints.splice(i, 1)[0]);
    }
    const end = Math.min(deadline, performance.now() + (internet ? 18e3 : 6500));
    for (let i = 0; i < endpoints.length; i++) {
      running();
      signal?.throwIfAborted();
      const remaining = end - performance.now();
      if (remaining <= 0 || !membershipProof && invite.expiresAt <= Date.now()) break;
      const endpoint = endpoints[i];
      const timeout = Math.max(1, Math.min(endpoint.peerId ? 12e3 : 4e3, Math.floor(remaining / (endpoints.length - i))));
      const attemptEnd = performance.now() + timeout;
      let secure, remote;
      try {
        secure = await pin(endpoint, invite.fingerprint, timeout, signal);
        signal?.throwIfAborted();
        const now = performance.now();
        const handshakeTimeout = Math.ceil(Math.min(end - now, Math.max(attemptEnd - now, preflightMs + 500)));
        if (handshakeTimeout < 1) throw unavailable();
        const address = endpoint.peerId ? "oleaf.invalid" : isIP(endpoint.host) === 6 ? "[" + endpoint.host + "]" : endpoint.host;
        remote = new WebSocket("wss://" + address + ":" + (endpoint.port ?? 443) + "/signal", {
          createConnection: () => secure,
          headers: { ...guestHeaders(invite), ...membershipProof ? { [existingOnly ? "x-oleaf-existing-membership" : "x-oleaf-membership"]: membershipProof } : {} },
          handshakeTimeout,
          maxPayload,
          perMessageDeflate: false
        });
        remote.on("error", () => {
        });
        await once(remote, "open");
        signal?.throwIfAborted();
        return remote;
      } catch (error) {
        remote?.terminate();
        secure?.destroy();
        signal?.throwIfAborted();
        if (/403/.test(error.message)) throw new Error("O anfitri\xE3o recusou o convite. Pe\xE7a um novo convite.");
        if (i === endpoints.length - 1 && (/identidade TLS/.test(error.message) || error.code?.startsWith("PEER_"))) throw error;
      }
    }
    throw unavailable();
  }
  function observeCheckpoint(route, peerId, state, proof) {
    if (route.revoked || !succession.token(proof) || state?.roomId !== route.invite.roomId || !succession.sameGrant(state.grant, route.invite)) return;
    const proofHash = succession.hash(proof);
    const designated = state.successorId === peerId && Array.isArray(state.candidates) ? state.candidates.find((candidate) => candidate?.peerId === peerId)?.invitation : void 0;
    const checkpoint = route.checkpoints.get(proofHash);
    if (checkpoint && (state.term < checkpoint.term || state.term === checkpoint.term && state.revision < checkpoint.revision)) return;
    route.checkpoints.set(proofHash, { peerId, stateId: state.stateId, term: state.term, revision: state.revision, designated });
    const entry = standbys.get(state.roomId);
    if (entry?.source !== route || entry.self.tokenHash !== proofHash || entry.self.identity.id !== peerId) return proofHash;
    if (entry.state.stateId !== state.stateId) {
      const self = succession.checkState(state, proof);
      succession.check(self.identity.id === peerId && state.ownerTokenHash === entry.state.ownerTokenHash && state.term === entry.state.term && state.coordinatorId === entry.state.coordinatorId && state.revision > entry.state.revision && state.room.createdAt === entry.state.room.createdAt && state.room.ownerId === entry.state.room.ownerId && pilot.allowsReplica(state, self));
      const images = pilot.replicaAssets(state, entry.assets, entry.avatars);
      Object.assign(entry, { state, self, ...images });
    }
    entry.elected = entry.invitation === designated;
    return proofHash;
  }
  function revokeCheckpoint(route, proofHash, roomClosed) {
    if (roomClosed) {
      route.revoked = true;
      route.checkpoints.clear();
    } else if (proofHash) route.checkpoints.delete(proofHash);
    const entry = standbys.get(route.invite.roomId);
    if (entry && entry.source.invite.fingerprint === route.invite.fingerprint && succession.sameGrant(entry.state.grant, route.invite) && (roomClosed || entry.self.tokenHash === proofHash)) standbys.delete(route.invite.roomId);
  }
  function attachBridge(client) {
    let upstream, route, busy = false;
    const lifetime = new AbortController();
    const deadline = setTimeout(() => client.terminate(), 12e3);
    client.on("error", () => {
    });
    client.once("close", () => {
      clearTimeout(deadline);
      lifetime.abort();
      route?.clients.delete(client);
      upstream?.terminate();
    });
    client.on("message", async (raw, binary) => {
      if (binary) {
        client.terminate();
        return;
      }
      if (upstream) {
        send(upstream, raw);
        return;
      }
      if (busy) {
        client.terminate();
        return;
      }
      busy = true;
      try {
        const first = JSON.parse(raw);
        route = routes.get(first?.data?.key);
        if (first?.op !== "hello" || !route || route.revoked || !route.proof && route.invite.expiresAt <= Date.now()) {
          client.close(1008, "Convite inv\xE1lido");
          return;
        }
        route.clients.add(client);
        const signal = AbortSignal.any([lifetime.signal, route.lifetime.signal]);
        const probe = route.probe;
        route.probe = void 0;
        clearTimeout(route.probeTimer);
        const remote = probe?.readyState === WebSocket.OPEN ? probe : await openRemote(route.invite, signal, route.proof, route.internetOnly, Infinity, route.existingOnly, route.preferred);
        if (client.readyState !== WebSocket.OPEN || signal.aborted) {
          remote.terminate();
          return;
        }
        upstream = remote;
        upstreams.set(remote, route);
        let peerId, proofHash;
        upstream.once("close", (code, reason) => {
          upstreams.delete(remote);
          if (code === 1008 && peerId) revokeCheckpoint(route, proofHash, reason.toString() === "Sala encerrada");
          if (client.readyState === WebSocket.OPEN && code === 1008) client.close(1008, "Convite encerrado");
          else client.terminate();
        });
        upstream.on("message", (frame, isBinary) => {
          if (isBinary) {
            client.terminate();
            return;
          }
          try {
            const msg = JSON.parse(frame);
            if (!peerId && msg.id === first.id && msg.ok && succession.token(msg.result?.resumeToken)) {
              peerId = msg.result.identity?.id;
            }
            if (peerId && msg.event === "succession") proofHash = observeCheckpoint(route, peerId, msg.data, msg.proof) ?? proofHash;
            if (peerId && msg.event === "succession" && msg.data?.members?.some((m) => m.identity.id === peerId && m.tokenHash === succession.hash(msg.proof))) {
              const sourceContact = encodeInvite(route.invite, { allowExpired: true });
              store.remember(msg.data, msg.proof, [sourceContact], {}, sourceContact);
            }
            if (msg.event === "roomDeleted") acceptDeletion(msg.data);
          } catch {
          }
          send(client, frame);
        });
        client.once("close", () => {
          if (route.checkpoints.size > 64) route.checkpoints.delete(proofHash);
        });
        first.data.key = route.invite.token;
        send(upstream, JSON.stringify(first));
        clearTimeout(deadline);
      } catch {
        client.terminate();
      }
    });
  }
  function ensureBridge() {
    running();
    bridgeListener ??= (async () => {
      const bridge = manage(http.createServer(headers, (_req, res) => res.writeHead(404, { Connection: "close" }).end()));
      const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload });
      bridge.once("close", () => wss.close());
      bridge.on("upgrade", (req, socket, head) => {
        if (req.url !== "/signal" || req.headers.host !== "127.0.0.1:" + bridge.address().port || req.headers.origin && !/^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(req.headers.origin) || wss.clients.size >= 32) return rejectUpgrade(socket);
        wss.handleUpgrade(req, socket, head, attachBridge);
      });
      return listen(bridge, "127.0.0.1", 0);
    })().catch((error) => {
      bridgeListener = void 0;
      throw error;
    });
    return bridgeListener;
  }
  function findRoute(invite) {
    for (const [key, route] of routes) {
      if (!route.internetOnly && !route.proof && route.invite.token === invite.token && route.invite.fingerprint === invite.fingerprint) return key;
    }
  }
  function disconnectInvite(accessKey) {
    const route = routes.get(accessKey);
    if (!route) return;
    routes.delete(accessKey);
    route.lifetime.abort();
    clearTimeout(route.probeTimer);
    route.probe?.terminate();
    for (const client of route.clients) client.terminate();
    route.clients.clear();
  }
  function compareState(state, previous) {
    if (!previous) return;
    succession.check(state.term > previous.term || state.term === previous.term && state.coordinatorId === previous.coordinatorId && (state.stateId === previous.stateId || state.revision > previous.revision));
  }
  function pruneExpired() {
    for (const [id, entry] of standbys) if (entry.state.grant.expiresAt <= Date.now()) standbys.delete(id);
    for (const [id, entry] of replicas) if (!store.get(id) && !entry.pilot.validGrant(entry.state.grant)) {
      replicas.delete(id);
      void entry.pilot.close().catch(() => {
      });
    }
  }
  async function queryPeer(text, entry, tomb, deadline = Date.now() + 4500, offerNonce, internetOnly = false, view = "full", preferred) {
    const invite = decodeInvite(text, { allowExpired: true });
    if (invite.fingerprint === identity.fingerprint) return;
    if (invite.roomId !== (entry?.state.roomId ?? tomb?.record.roomId)) return;
    const endpoints = [...tunnel.active ? [{ peerId: "oleaf-v1-node-" + invite.fingerprint }] : [], ...internetOnly ? [] : invite.endpoints];
    if (preferred) {
      const index = endpoints.findIndex((e) => e.peerId === preferred.peerId && e.host === preferred.host && e.port === preferred.port);
      if (index > 0) endpoints.unshift(endpoints.splice(index, 1)[0]);
    }
    for (const [index, endpoint] of endpoints.entries()) {
      if (stopped || Date.now() >= deadline) return;
      const remaining = deadline - Date.now();
      const fairShare = remaining / (endpoints.length - index);
      const allowance = preferred && index === 0 ? Math.max(fairShare, remaining / 2) : fairShare;
      const attemptEnd = Date.now() + Math.max(1, Math.floor(allowance));
      let socket;
      try {
        socket = await pin(endpoint, invite.fingerprint, Math.min(endpoint.peerId ? 3e3 : 650, Math.max(1, attemptEnd - Date.now())));
        const proof = entry?.proof ?? tomb.proof;
        const admission = entry ? admissionFor(entry) : void 0;
        const body = JSON.stringify(authority.seal({ roomId: invite.roomId, target: invite.fingerprint, memberHash: succession.hash(proof), nonce: randomBytes(16).toString("hex"), at: Date.now(), view, ...entry ? { admission, needAdmission: !admission.length } : {}, ...offerNonce ? { offerNonce } : {}, ...tomb ? { deleted: tomb.record } : {} }, authority.memberKey(proof)));
        const response = await new Promise((resolve, reject) => {
          let raw = Buffer.alloc(0);
          const timer = setTimeout(() => {
            socket.destroy();
            reject(unavailable());
          }, Math.max(1, Math.min(offerNonce ? 5e3 : 1200, attemptEnd - Date.now())));
          const finish = () => {
            clearTimeout(timer);
            socket.destroy();
          };
          socket.on("error", (error) => {
            finish();
            reject(error);
          });
          socket.on("close", () => {
            finish();
            reject(unavailable());
          });
          socket.on("data", (chunk) => {
            raw = Buffer.concat([raw, chunk]);
            if (raw.length > 2 * 1024 * 1024) {
              finish();
              reject(unavailable());
              return;
            }
            const index2 = raw.indexOf("\r\n\r\n");
            if (index2 < 0) return;
            const head = raw.subarray(0, index2).toString();
            if (!/^HTTP\/1\.[01] 200 /m.test(head)) {
              finish();
              reject(unavailable());
              return;
            }
            const length = Number(/content-length:\s*(\d+)/i.exec(head)?.[1]);
            if (Number.isInteger(length) && raw.length >= index2 + 4 + length) {
              try {
                const value = JSON.parse(raw.subarray(index2 + 4, index2 + 4 + length));
                finish();
                resolve(value);
              } catch (error) {
                finish();
                reject(error);
              }
            }
          });
          const host2 = endpoint.peerId ? "oleaf.invalid" : isIP(endpoint.host) === 6 ? "[" + endpoint.host + "]" : endpoint.host;
          socket.write("POST /room-state HTTP/1.1\r\nHost: " + host2 + ":" + (endpoint.port ?? 443) + "\r\nContent-Type: application/json\r\nContent-Length: " + Buffer.byteLength(body) + "\r\nConnection: close\r\n\r\n" + body);
        });
        if (response.deleted) {
          if (response.deleted.roomId !== invite.roomId) throw Error("Resposta de outra sala.");
          const signed = response.deleted, state = entry?.state;
          if (state && signed.action === "delete" && signed.ownerId === state.room.ownerId && signed.createdAt === state.room.createdAt && authority.valid(signed, state.authority?.publicKey)) {
            try {
              acceptDeletion(signed);
            } catch (error) {
              error.pendingDeletion = true;
              throw error;
            }
          } else acceptDeletion(signed);
          return { deleted: true };
        }
        const contact = decodeInvite(response.invitation, { allowExpired: true });
        if (contact.roomId !== invite.roomId || contact.fingerprint !== invite.fingerprint) throw Error("Contato inv\xE1lido.");
        if (entry && response.recipientAdmission?.length) {
          const leaf = response.recipientAdmission.at(-1);
          if (leaf.memberKey !== authority.memberPublic(entry.proof) || leaf.tokenHash !== succession.hash(entry.proof) || leaf.memberId !== entry.selfId) throw Error("Admiss\xE3o de outra identidade.");
          const updated = store.admitPath(invite.roomId, response.recipientAdmission);
          (replicas.get(invite.roomId)?.pilot ?? pilot).adoptAdmissions(updated.state);
        }
        if (entry && response.state) {
          const incoming = response.state, local2 = store.get(invite.roomId);
          if (!local2 || incoming.roomId !== invite.roomId || incoming.room?.id !== invite.roomId || incoming.room.ownerId !== local2.state.room.ownerId || incoming.room.createdAt !== local2.state.room.createdAt || !authority.valid(incoming.authority, local2.state.authority?.publicKey) || authority.canonical(incoming.authority.room) !== authority.canonical(incoming.room)) throw Error("Resposta de outra sala.");
          if (incoming.room.updatedAt >= local2.state.room.updatedAt) {
            const next = { ...local2.state, room: incoming.room, authority: incoming.authority };
            next.stateId = succession.stateId(next);
            const images = pilot.replicaAssets(next, response.assets, response.avatars, local2);
            if (next.stateId !== local2.state.stateId || Object.keys(images.assets).some((id) => !local2.assets[id]) || Object.keys(images.avatars).some((id) => !local2.avatars[id])) {
              store.remember(next, local2.proof, [response.invitation], images);
              (replicas.get(invite.roomId)?.pilot ?? pilot).adoptRoomState(next, images);
            }
          }
        }
        if (!endpoint.peerId) response.invitation = encodeInvite({ ...contact, endpoints: [endpoint, ...contact.endpoints.filter((e) => e.host !== endpoint.host || e.port !== endpoint.port)].slice(0, 8) }, { allowExpired: true });
        store.updateContacts(invite.roomId, [response.invitation]);
        return { ...response, via: endpoint };
      } catch (error) {
        socket?.destroy();
        if (error.pendingDeletion) throw error;
      }
    }
  }
  function needsPublicClaim(id, source) {
    return source === pilot && pendingPrimaryClaims.has(id);
  }
  async function contactRoutes(roomId) {
    const entry = store.get(roomId);
    if (!entry) throw Error("Esta sala n\xE3o est\xE1 salva ou foi exclu\xEDda.");
    const available = [];
    const seen = /* @__PURE__ */ new Set([identity.fingerprint]), contacts = entry.contacts.filter((text) => {
      const key = decodeInvite(text, { allowExpired: true }).fingerprint;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const deadline = Date.now() + preflightMs;
    for (let i = 0; i < contacts.length; i += contactsPerBatch) {
      running();
      const remainingBatches = Math.ceil((contacts.length - i) / contactsPerBatch);
      const batchDeadline = Date.now() + Math.max(1, Math.floor((deadline - Date.now()) / remainingBatches));
      const peers = await Promise.all(contacts.slice(i, i + contactsPerBatch).map((text) => queryPeer(text, entry, void 0, batchDeadline, void 0, false, "routes")));
      if (store.deletion(roomId)) throw Error("Esta sala foi exclu\xEDda por quem a criou.");
      available.push(...peers.filter((peer) => peer?.invitation));
    }
    const current = store.get(roomId), self = await ownContact(current), source = replicas.get(roomId)?.pilot ?? pilot;
    available.push({ invitation: self, term: current.state.term, activeMembers: source.activeMembers(roomId), serving: source.isServing(roomId), needsPublicClaim: needsPublicClaim(roomId, source) });
    available.sort((a, b) => Number((b.activeMembers ?? 0) > 0) - Number((a.activeMembers ?? 0) > 0) || Number(b.serving) - Number(a.serving) || b.term - a.term || Number(b.invitation !== self) - Number(a.invitation !== self) || decodeInvite(a.invitation, { allowExpired: true }).fingerprint.localeCompare(decodeInvite(b.invitation, { allowExpired: true }).fingerprint));
    return { available, current, self };
  }
  function preflight(roomId) {
    if (!preflights.has(roomId)) {
      const work = contactRoutes(roomId).finally(() => preflights.delete(roomId));
      preflights.set(roomId, work);
    }
    return preflights.get(roomId);
  }
  function responds(socket) {
    return new Promise((resolve) => {
      if (socket.readyState !== WebSocket.OPEN) {
        resolve(false);
        return;
      }
      const nonce = randomBytes(16);
      const done = (value) => {
        clearTimeout(timer);
        socket.off("pong", pong);
        socket.off("close", closed);
        resolve(value);
      };
      const closed = () => done(false), pong = (data) => {
        if (data.equals(nonce)) done(true);
      };
      const timer = setTimeout(closed, 900);
      socket.on("pong", pong);
      socket.once("close", closed);
      try {
        socket.ping(nonce, (err) => {
          if (err) closed();
        });
      } catch {
        closed();
      }
    });
  }
  async function rendezvousOffer(roomId, nonce) {
    const { available, self } = await preflight(roomId);
    const current = store.get(roomId);
    if (!current) throw unavailable();
    const active = available.find((peer) => peer.serving && !peer.needsPublicClaim);
    if (active && active.invitation !== self) {
      const result2 = (await queryPeer(active.invitation, current, void 0, Date.now() + offerQueryMs, nonce, false, "routes", active.via))?.offer;
      if (!result2 || store.deletion(roomId)) throw unavailable();
      const target = decodeInvite(result2.invitation);
      if (target.fingerprint !== decodeInvite(active.invitation, { allowExpired: true }).fingerprint || !validOffer(result2, current, nonce, target.fingerprint)) throw unavailable();
      const alias = authority.seal({ action: "redirect", roomId, nonce, from: identity.fingerprint, to: target.fingerprint, invitation: succession.hash(result2.invitation) }, authority.memberKey(current.proof));
      return { ...result2, alias, aliasAdmission: admissionFor(store.get(roomId)) };
    }
    if (!active && await liveUpstream(roomId)) throw unavailable();
    const source = replicas.get(roomId)?.pilot ?? pilot;
    const result = await offer(current, source.isServing(roomId) ? source : startReplica(current), nonce);
    if (source === pilot) pendingPrimaryClaims.delete(roomId);
    return result;
  }
  async function liveUpstream(roomId) {
    const sources = [...upstreams].filter(([, route]) => route.invite.roomId === roomId && route.invite.fingerprint !== identity.fingerprint);
    return (await Promise.all(sources.map(([socket]) => responds(socket)))).some(Boolean);
  }
  async function savedRoute(roomId) {
    const { available, current, self } = await preflight(roomId);
    const chosen = available[0];
    if (!chosen.serving && await liveUpstream(roomId)) throw unavailable();
    if (chosen.invitation !== self) {
      await queryPeer(chosen.invitation, current, void 0);
      if (!store.get(roomId)) throw unavailable();
    }
    if (chosen.invitation === self && !pilot.hasRoom(roomId)) startReplica(current);
    return connect(chosen.invitation, current.proof);
  }
  async function connect(text, proof, internetOnly = false, deadline = Infinity, existingOnly = false, preferred) {
    const invite = decodeInvite(text, { allowExpired: !!proof });
    if (store.deletion(invite.roomId)) throw Error("Esta sala foi exclu\xEDda por quem a criou.");
    if (proof && internetOnly && invite.fingerprint !== identity.fingerprint) {
      await queryPeer(text, store.get(invite.roomId), void 0, Date.now() + Math.min(4500, deadline - performance.now()), void 0, true, "routes");
      if (store.deletion(invite.roomId)) throw Error("Esta sala foi exclu\xEDda por quem a criou.");
    }
    const probe = await openRemote(invite, void 0, proof, internetOnly, deadline, existingOnly, preferred);
    try {
      const bridgePort = await ensureBridge();
      running();
      const accessKey = randomBytes(32).toString("base64url");
      if (routes.size >= 64) throw Error("Limite de conex\xF5es atingido.");
      const route = { invite, proof, internetOnly, existingOnly, preferred, clients: /* @__PURE__ */ new Set(), checkpoints: /* @__PURE__ */ new Map(), lifetime: new AbortController() };
      if (existingOnly) {
        route.probe = probe;
        route.probeTimer = setTimeout(() => {
          route.probe = void 0;
          probe.terminate();
        }, 1e3);
        route.probeTimer.unref();
      } else probe.close();
      routes.set(accessKey, route);
      return { config: { signalUrl: "ws://127.0.0.1:" + bridgePort + "/signal", accessKey, direct: true, profileScope: ["oleaf.direct", invite.fingerprint, invite.roomId, succession.hash(invite.token)].join(".") }, roomId: invite.roomId, code: invite.code, invitation: text, ...proof ? { resumeProof: proof } : {} };
    } catch (error) {
      probe.terminate();
      throw error;
    }
  }
  function trustedMembers(path2, signed, cached) {
    if (path2?.length) return authority.verifiedPath(path2, signed.publicKey, signed.room, cached?.state.ownerTokenHash) ? [{ publicKey: path2.at(-1).memberKey }] : [];
    return cached?.state.members ?? [];
  }
  function validOffer(result, cached, nonce, fingerprint) {
    const signed = result.authority;
    if (!signed || !authority.valid(signed, cached?.state.authority?.publicKey ?? signed.publicKey)) return false;
    const members = trustedMembers(result.admission, signed, cached);
    return authority.validRendezvous(result.coordinator, { nonce, fingerprint, roomId: signed.room.id, code: signed.room.code }, members);
  }
  async function discoverInternet(code, roomId, deadline) {
    if (typeof code !== "string" || !/^[A-HJ-NP-Z2-9]{8}$/.test(code) || roomId !== void 0 && (typeof roomId !== "string" || roomId.length > 64)) throw Error("C\xF3digo de sala inv\xE1lido.");
    const stream = await tunnel.dial("oleaf-v1-room-" + code, { v: 1, kind: "room", code }, Math.min(15e3, deadline - performance.now()));
    const secure = tls.connect({ socket: stream, rejectUnauthorized: false, minVersion: "TLSv1.2" });
    track(secure);
    const timer = setTimeout(() => secure.destroy(unavailable()), Math.max(1, Math.min(deadline - performance.now(), preflightMs + offerQueryMs + 1500)));
    try {
      await once(secure, "secureConnect");
      const fingerprint = createHash("sha256").update(secure.getPeerCertificate().raw).digest("hex");
      const nonce = randomBytes(16).toString("hex");
      const response = await new Promise((resolve, reject) => {
        let raw = Buffer.alloc(0);
        secure.on("error", reject);
        secure.on("close", () => reject(unavailable()));
        secure.on("data", (chunk) => {
          raw = Buffer.concat([raw, chunk]);
          if (raw.length > 128 * 1024) {
            reject(unavailable());
            secure.destroy();
            return;
          }
          const end = raw.indexOf("\r\n\r\n");
          if (end < 0) return;
          const head = raw.subarray(0, end).toString(), length = Number(/content-length:\s*(\d+)/i.exec(head)?.[1]);
          if (!/^HTTP\/1\.[01] 200 /m.test(head) || !Number.isSafeInteger(length) || length > 64 * 1024) {
            reject(unavailable());
            secure.destroy();
            return;
          }
          if (raw.length >= end + 4 + length) try {
            resolve(JSON.parse(raw.subarray(end + 4, end + 4 + length)));
          } catch {
            reject(unavailable());
          }
        });
        secure.write("GET /invite HTTP/1.1\r\nHost: oleaf.invalid\r\nx-oleaf-nonce: " + nonce + "\r\nConnection: close\r\n\r\n");
      });
      const invite = decodeInvite(response.invitation), signed = response.authority;
      if (invite.code !== code || roomId && invite.roomId !== roomId || signed?.room?.id !== invite.roomId || signed.room.code !== code || !authority.valid(signed, signed.publicKey)) throw Error("O encontro respondeu com outra sala ou identidade inv\xE1lida.");
      const cached = store.get(invite.roomId);
      if (store.deletion(invite.roomId)) throw Error("Esta sala foi exclu\xEDda por quem a criou.");
      if (cached && (!authority.valid(signed, cached.state.authority.publicKey) || signed.room.ownerId !== cached.state.room.ownerId || signed.room.createdAt !== cached.state.room.createdAt)) throw Error("A identidade de quem criou a sala mudou.");
      if (invite.fingerprint !== fingerprint) {
        const alias = response.alias, members = trustedMembers(response.aliasAdmission, signed, cached);
        if (alias?.action !== "redirect" || alias.roomId !== invite.roomId || alias.nonce !== nonce || alias.from !== fingerprint || alias.to !== invite.fingerprint || alias.invitation !== succession.hash(response.invitation) || !members.some((m) => m.publicKey === alias.publicKey) || !authority.valid(alias, alias.publicKey)) throw Error("Redirecionamento de sala inv\xE1lido.");
      }
      if ((cached || response.admission?.length || invite.fingerprint !== fingerprint) && !validOffer(response, cached, nonce, invite.fingerprint)) throw Error("N\xE3o foi poss\xEDvel autenticar o coordenador desta sala.");
      return { text: response.invitation, proof: cached?.proof };
    } finally {
      clearTimeout(timer);
      secure.destroy();
    }
  }
  const syncTimer = setInterval(() => {
    if (syncing || stopped) return;
    syncing = true;
    void (async () => {
      try {
        const all = [...store.deletions().map((tomb) => ({ id: tomb.record.roomId, tomb, entry: void 0, contacts: tomb.contacts })), ...store.entries().map((entry) => ({ id: entry.state.roomId, entry, tomb: void 0, contacts: entry.contacts }))];
        const offset = syncCursor % Math.max(1, all.length), jobs = [...all.slice(offset), ...all.slice(0, offset)];
        const deadline = Date.now() + 5500;
        for (let i = 0; i < jobs.length && Date.now() < deadline && !stopped; i += 2) await Promise.all(jobs.slice(i, i + 2).map((job) => {
          const cursor = contactCursors.get(job.id) ?? 0;
          contactCursors.set(job.id, cursor + 1);
          const text = job.contacts[cursor % job.contacts.length];
          return text ? queryPeer(text, job.entry, job.tomb, deadline).catch(() => {
          }) : void 0;
        }));
        syncCursor += 2;
      } finally {
        syncing = false;
      }
    })();
  }, 3e4);
  syncTimer.unref();
  if (store.entries().length || store.deletions().length) await ensureTLSListener();
  function authorizeRoomMutation({ roomId, op, input } = {}) {
    const entry = store.get(roomId);
    if (!entry || entry.selfId !== entry.state.room.ownerId) throw Error("Somente quem criou a sala pode fazer isso.");
    const previous = entry.state.room;
    if (op === "remove") return store.signOwner({ action: "delete", roomId, ownerId: previous.ownerId, createdAt: previous.createdAt, deletedAt: Date.now() });
    if (op !== "update") throw Error("Altera\xE7\xE3o inv\xE1lida.");
    const fields = roomInput({ ...input, capacity: input?.capacity ?? previous.capacity });
    if (fields.visual) {
      const visual = { ...fields.visual };
      for (const key of ["image", "banner"]) {
        if (visual[key] === null) {
          delete visual[key];
          delete visual[key + "Id"];
        } else if (visual[key]) {
          visual[key + "Id"] = succession.hash(visual[key]);
          delete visual[key];
        }
      }
      fields.visual = visual;
    }
    return store.signOwner({ action: "room", room: { ...previous, ...fields, updatedAt: Math.max(Date.now(), previous.updatedAt + 1) } });
  }
  function savedRoom(entry) {
    return { ...entry.state.room, code: entry.contacts.at(-1) ?? entry.state.room.code, selfId: entry.selfId, members: [], offline: true, visual: { ...entry.state.room.visual, ...Object.fromEntries(["image", "banner"].flatMap((key) => entry.assets[entry.state.room.visual?.[key + "Id"]] ? [[key, entry.assets[entry.state.room.visual[key + "Id"]]]] : [])) } };
  }
  return {
    async readImageSource(crop) {
      running();
      return imageSources.read(crop);
    },
    async saveImageSource(input) {
      running();
      imageSources.save(input);
    },
    async internetInfo() {
      const info = await tunnel.info();
      running();
      if (store.entries().length) await ensureTLSListener();
      running();
      const serving = (id) => (replicas.get(id)?.pilot ?? pilot).isServing(id);
      const legacy = store.entries().filter((entry) => !serving(entry.state.roomId) && !admissionFor(entry).length);
      const next = legacy.sort((a, b) => (legacyEligibility.get(a.state.roomId)?.at ?? 0) - (legacyEligibility.get(b.state.roomId)?.at ?? 0))[0];
      if (next && Date.now() - (legacyEligibility.get(next.state.roomId)?.at ?? 0) >= 4e3) {
        const id = next.state.roomId;
        try {
          const { available, self } = await preflight(id);
          legacyEligibility.set(id, { at: Date.now(), eligible: !available.some((peer) => peer.serving && peer.invitation !== self) });
        } catch {
          legacyEligibility.delete(id);
        }
      }
      return { ...info, fingerprint: identity.fingerprint, rooms: store.entries().map((entry) => ({
        roomId: entry.state.roomId,
        code: entry.state.room.code,
        serving: serving(entry.state.roomId),
        eligible: serving(entry.state.roomId) || !!admissionFor(entry).length || legacyEligibility.get(entry.state.roomId)?.eligible === true
      })) };
    },
    async connectInternet({ code, roomId } = {}) {
      running();
      if (pendingConnections >= 8) throw Error("Aguarde as conex\xF5es em andamento.");
      pendingConnections++;
      const deadline = performance.now() + 4e4;
      try {
        const found = await discoverInternet(code, roomId, deadline);
        return await connect(found.text, found.proof, true, deadline);
      } finally {
        pendingConnections--;
      }
    },
    async resumeExistingRoom(roomId) {
      for (let attempt = 0; attempt < 2; attempt++) {
        const { available, current } = await preflight(roomId);
        const host2 = available.find((peer) => peer.serving && !peer.needsPublicClaim && (peer.needsPublicClaim === false || peer.activeMembers !== 0));
        if (!host2) {
          if (await liveUpstream(roomId) || !store.get(roomId)) throw unavailable();
          running();
          legacyEligibility.set(roomId, { at: Date.now(), eligible: true });
          return null;
        }
        try {
          return await connect(host2.invitation, current.proof, false, Infinity, true, host2.via);
        } catch (error) {
          if (attempt || stopped || store.deletion(roomId)) throw error;
        }
      }
    },
    async resumeLocalRoom(roomId) {
      running();
      if (!store.get(roomId)) throw Error("Esta sala n\xE3o est\xE1 salva ou foi exclu\xEDda.");
      await ensureTLSListener();
      running();
      const entry = store.get(roomId);
      if (!entry) throw Error("Esta sala n\xE3o est\xE1 salva ou foi exclu\xEDda.");
      const resolved = await rendezvousOffer(roomId, randomBytes(16).toString("hex"));
      const electedHere = decodeInvite(resolved.invitation).fingerprint === identity.fingerprint;
      return connect(resolved.invitation, entry.proof, false, Infinity, electedHere);
    },
    migrateLegacy(proofs) {
      if (store.migrationDone) return null;
      if (!Array.isArray(proofs) || proofs.length > 32 || !proofs.every(succession.token)) throw Error("Credenciais de migra\xE7\xE3o inv\xE1lidas.");
      for (const name of ["legacy-salas-0.4.5.json", "oleaf-pilot-rooms.json"]) {
        const file = path.join(profilePath, name);
        if (!fs.existsSync(file)) continue;
        if (fs.statSync(file).size > 4 * 1024 * 1024) throw Error("Arquivo legado grande demais.");
        const saved = JSON.parse(fs.readFileSync(file, "utf8"));
        if (Array.isArray(saved.rooms)) saved.rooms = saved.rooms.filter((room) => !store.deletion(room.id));
        const result = pilot.importOwnedLegacy(saved, proofs);
        if (result) {
          store.markMigrated();
          return result;
        }
      }
      return null;
    },
    authorizeRoomMutation,
    updateSavedRoom({ roomId, input } = {}) {
      running();
      const signed = authorizeRoomMutation({ roomId, op: "update", input }), entry = store.get(roomId);
      const supplied = {};
      for (const key of ["image", "banner"]) {
        const value = input?.visual?.[key], id = signed.room.visual?.[key + "Id"];
        if (value) supplied[id] = value;
        else if (id && (id !== entry.state.room.visual?.[key + "Id"] || !entry.assets[id])) throw Error("Esta imagem n\xE3o pertence \xE0 sala.");
      }
      const state = { ...entry.state, room: signed.room, authority: signed, revision: entry.state.revision + 1 };
      state.stateId = succession.stateId(state);
      const images = pilot.replicaAssets(state, supplied, entry.avatars, entry);
      store.remember(state, entry.proof, [], images);
      pilot.adoptRoomState(state, images);
      replicas.get(roomId)?.pilot.adoptRoomState(state, images);
      return savedRoom(store.get(roomId));
    },
    listSavedRooms() {
      return store.entries().map(savedRoom);
    },
    resumeSavedRoom(roomId) {
      if (!resumes.has(roomId)) {
        const task = savedRoute(roomId).finally(() => resumes.delete(roomId));
        resumes.set(roomId, task);
      }
      return resumes.get(roomId);
    },
    config: { signalUrl: local.url.replace("http:", "ws:") + "/signal", accessKey: identity.accessKey, direct: true, profileScope: "oleaf.direct.local" },
    async makeInvite({ roomId, code, token, expiresAt, address } = {}) {
      running();
      const hostPilot = replicas.get(roomId)?.pilot ?? pilot;
      const grant = hostPilot.validGrant({ roomId, code, token, expiresAt });
      if (!grant) throw new Error("Este convite de sala \xE9 inv\xE1lido ou j\xE1 expirou.");
      if (address) parseAddress(address, port || 1);
      const bound = await ensureTLSListener();
      running();
      return encodeInvite({ v: 1, fingerprint: identity.fingerprint, endpoints: getEndpoints({ ...bound, advertisedHosts, address }), ...grant });
    },
    async prepareSuccession({ state, proof, assets, avatars } = {}) {
      running();
      pruneExpired();
      const self = succession.checkState(state, proof);
      const source = [...routes.values()].find((route) => {
        const checkpoint = route.checkpoints.get(self.tokenHash);
        return succession.sameGrant(state.grant, route.invite) && checkpoint?.peerId === self.identity.id && checkpoint.stateId === state.stateId && checkpoint.term === state.term && checkpoint.revision >= state.revision;
      });
      succession.check(source && pilot.allowsReplica(state, self));
      const active = replicas.get(state.roomId);
      if (active) succession.check(active.self.tokenHash === self.tokenHash && active.state.ownerTokenHash === state.ownerTokenHash && succession.sameGrant(active.state.grant, state.grant) && state.term > active.state.term);
      const images = pilot.replicaAssets(state, assets, avatars, standbys.get(state.roomId));
      const bound = await ensureTLSListener();
      running();
      const previous = standbys.get(state.roomId);
      succession.check(!previous || previous.self.tokenHash === self.tokenHash);
      compareState(state, previous?.state);
      succession.check(standbys.size < 32 || previous);
      const invitation = encodeInvite({ v: 1, fingerprint: identity.fingerprint, endpoints: getEndpoints({ ...bound, advertisedHosts }), ...state.grant });
      const latest = source.checkpoints.get(self.tokenHash);
      succession.check(latest?.stateId === state.stateId);
      store.remember(state, proof, [invitation, encodeInvite(source.invite, { allowExpired: true })], images);
      standbys.set(state.roomId, { state, self, invitation, source, elected: latest.designated === invitation, ...images });
      return { roomId: state.roomId, peerId: self.identity.id, invitation, stateId: state.stateId };
    },
    releaseSuccession({ roomId, proof } = {}) {
      const entry = standbys.get(roomId);
      if (entry && succession.token(proof) && entry.self.tokenHash === succession.hash(proof)) standbys.delete(roomId);
    },
    async activateSuccession({ roomId, stateId, proof } = {}) {
      running();
      pruneExpired();
      const active = replicas.get(roomId);
      const standby = standbys.get(roomId);
      const entry = standby?.state.stateId === stateId ? standby : active;
      succession.check(entry && entry.state.stateId === stateId && succession.token(proof) && entry.self.tokenHash === succession.hash(proof));
      const result = { roomId, peerId: entry.self.identity.id, invitation: entry.invitation };
      if (entry === active) return result;
      succession.check(entry.elected);
      const { available, self } = await preflight(roomId);
      const activeHost = available.some((peer) => peer.serving && peer.activeMembers > 0 && peer.invitation !== self);
      succession.check(!activeHost && store.get(roomId) && standbys.get(roomId) === standby);
      if (!entry.state.delegated) succession.check(!await liveUpstream(roomId));
      succession.check(replicas.size < 32 || active);
      const replica = createPilotServer({
        accessKey: randomBytes(32).toString("base64url"),
        directMode: true,
        persistentHost: true,
        beforeMembership: preflight,
        replica: { state: entry.state, peerId: result.peerId, assets: entry.assets, avatarAssets: entry.avatars, signAdmission: replicaSigner(store.get(roomId)) },
        onCheckpoint(state, _proof, assets, avatars) {
          const saved = store.get(roomId);
          if (saved) store.remember(state, saved.proof, [], { assets, avatars });
        },
        onDeleted: (record) => acceptDeletion(record, true)
      });
      replicas.set(roomId, { state: entry.state, self: entry.self, invitation: entry.invitation, pilot: replica });
      standbys.delete(roomId);
      if (active) await active.pilot.close();
      return result;
    },
    async connectInvite(text) {
      running();
      const invite = decodeInvite(text);
      if (store.deletion(invite.roomId)) throw Error("Esta sala foi exclu\xEDda por quem a criou.");
      for (const [key, route] of routes) if (!route.proof && !route.clients.size && route.invite.expiresAt <= Date.now()) disconnectInvite(key);
      if (pendingConnections >= 8) throw new Error("H\xE1 muitas conex\xF5es em andamento.");
      pendingConnections++;
      try {
        const existing = routes.get(findRoute(invite));
        const probe = await openRemote(invite, existing?.lifetime.signal);
        probe.close();
        const bridgePort = await ensureBridge();
        running();
        existing?.lifetime.signal.throwIfAborted();
        let accessKey = findRoute(invite);
        if (!accessKey && routes.size >= 64) throw new Error("Limite de conex\xF5es com salas atingido.");
        if (accessKey) routes.get(accessKey).invite = invite;
        else {
          accessKey = randomBytes(32).toString("base64url");
          routes.set(accessKey, { invite, clients: /* @__PURE__ */ new Set(), checkpoints: /* @__PURE__ */ new Map(), lifetime: new AbortController() });
        }
        const grantScope = createHash("sha256").update(invite.token).digest("hex");
        return {
          config: {
            signalUrl: "ws://127.0.0.1:" + bridgePort + "/signal",
            accessKey,
            direct: true,
            profileScope: ["oleaf.direct", invite.fingerprint, invite.roomId, grantScope].join(".")
          },
          roomId: invite.roomId,
          code: invite.code,
          invitation: text
        };
      } finally {
        pendingConnections--;
      }
    },
    disconnectInvite,
    close() {
      stopped = true;
      clearInterval(syncTimer);
      closing ??= (async () => {
        await tunnel.close();
        for (const server of virtualServers.values()) server.close();
        virtualServers.clear();
        for (const socket of sockets) socket.destroy();
        await Promise.allSettled([tlsListener, bridgeListener]);
        const waits = [];
        for (const server of servers) if (server.listening) waits.push(new Promise((resolve) => server.close(resolve)));
        for (const socket of sockets) socket.destroy();
        for (const key of routes.keys()) disconnectInvite(key);
        await Promise.all([...waits, pilot.close(), ...[...replicas.values()].map((entry) => entry.pilot.close())]);
        standbys.clear();
        replicas.clear();
      })();
      return closing;
    }
  };
}
module.exports = { startDirectRuntime };
