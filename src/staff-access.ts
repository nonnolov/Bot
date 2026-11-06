export function hasStaffRole(allowed:readonly string[],memberRoles:readonly string[],isOwner=false):boolean {
 return isOwner || allowed.some(role=>memberRoles.includes(role));
}
export function hasBotAdminRole(allowed:readonly string[],memberRoles:readonly string[],isAdministrator:boolean):boolean {
 return isAdministrator || allowed.some(role=>memberRoles.includes(role));
}
