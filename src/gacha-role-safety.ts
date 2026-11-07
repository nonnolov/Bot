export function hasUnsafeRoleOverwrite(allowBits:Iterable<bigint>){for(const bits of allowBits)if(bits!==0n)return true;return false;}
