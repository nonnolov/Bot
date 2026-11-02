export function secureDatabaseUrl(value:string):string {
 let parsed:URL;try{parsed=new URL(value);}catch{throw new Error('Invalid DATABASE_URL');}
 if(!['postgres:','postgresql:'].includes(parsed.protocol))throw new Error('DATABASE_URL must be a PostgreSQL URL');
 if(parsed.port==='6543')throw new Error('Use a PostgreSQL session pooler or direct connection, not transaction pooler port 6543');
 const mode=parsed.searchParams.get('sslmode');if(mode&&!['require','verify-ca','verify-full'].includes(mode))throw new Error('DATABASE_URL must enforce TLS verification');
 for(const key of parsed.searchParams.keys())if(key!=='sslmode')throw new Error('DATABASE_URL has unsupported connection options');
 parsed.searchParams.delete('sslmode');return parsed.toString();
}
