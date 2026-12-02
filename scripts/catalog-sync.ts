import {toolPages} from '../src/tools/registry.ts';
import {syncCatalogWithRegistry,type CatalogStore} from '../server/tools/catalog-sync.ts';
export function syncCatalog(store:CatalogStore,apply=false){
 return syncCatalogWithRegistry(store,toolPages,apply);
}

import {createSupabaseCatalogStore} from '../server/tools/supabase-catalog-store.ts';
// Release planning never accepts an apply flag or an injected write-capable store.
export function planCatalogRegistration(env=process.env){
 return syncCatalog(createSupabaseCatalogStore(env),false);
}
