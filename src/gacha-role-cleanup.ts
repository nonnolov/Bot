import type {GachaConfig} from './gacha-store.js';
/** Keep tiers and rates stable; an empty tier must be repaired by an administrator. */
export function removeMissingGachaRoles(config:GachaConfig,existing:ReadonlySet<string>):GachaConfig{return {...config,tiers:config.tiers.map(tier=>({...tier,roles:tier.roles.filter(id=>existing.has(id))}))};}
