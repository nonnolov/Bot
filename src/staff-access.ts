export function hasStaffRole(allowed:readonly string[],memberRoles:readonly string[],isOwner=false):boolean {
 return isOwner || allowed.some(role=>memberRoles.includes(role));
}
