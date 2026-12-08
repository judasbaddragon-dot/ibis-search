/*
 * providers/index.js — registro dos sites (adaptadores) disponíveis.
 *
 * Para adicionar um site: crie providers/<site>.js seguindo o contrato
 * descrito em common.js, registre aqui e libere SÓ os domínios dele no
 * manifest.json (host_permissions + CSP connect-src/frame-src).
 */
import { youtube } from './youtube.js';
import { demo } from './demo.js';
import { wildcard } from './wildcard.js';

export const PROVIDERS = Object.freeze([youtube, demo, wildcard]);
export const DEFAULT_PROVIDER = 'youtube';

export function getProvider(id) {
  return PROVIDERS.find((p) => p.id === id) || PROVIDERS.find((p) => p.id === DEFAULT_PROVIDER);
}
