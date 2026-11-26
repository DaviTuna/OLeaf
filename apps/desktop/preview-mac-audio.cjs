'use strict';
const path = require('node:path');
const { NativeAudioRouter } = require('./preview-audio.cjs');

function normalizeMacRoute(value) {
  if (!value || !['none', 'all', 'include', 'exclude', 'window'].includes(value.mode))
    throw new Error('Modo de áudio inválido.');
  if (['none', 'all', 'window'].includes(value.mode)) return {mode:value.mode, apps:[]};
  if (!Array.isArray(value.apps) || !value.apps.length || value.apps.length > 256 || value.apps.some(name =>
    typeof name !== 'string' || name.length > 240 || /\s/.test(name) || /\.exe$/i.test(name) || !/^[a-z\d_-]+(?:\.[a-z\d_-]+)+$/i.test(name)))
    throw new Error('Seleção de aplicativos inválida. Escolha pelo menos um aplicativo do Mac.');
  return {mode:value.mode, apps:[...new Set(value.apps)].sort()};
}

function bindMacWindow(sourceId) {
  const id = typeof sourceId === 'string' && /^window:([1-9][0-9]{0,9}):[0-9]+$/.exec(sourceId)?.[1];
  const windowId = Number(id);
  if (!id || !Number.isSafeInteger(windowId) || windowId > 0xffffffff)
    throw new Error('Selecione uma janela disponível para capturar seu áudio.');
  return {windowId};
}

class MacAudioRouter extends NativeAudioRouter {
  constructor(options) {
    super({...options, executable:options.executable ?? path.join(__dirname, 'bin/oleaf-audio'), normalize:normalizeMacRoute, bindWindow:bindMacWindow, startupTimeoutMs:60000, listTimeoutMs:60000});
  }
}
module.exports = {MacAudioRouter, normalizeMacRoute, bindMacWindow};
