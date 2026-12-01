import {toolPages} from '../src/tools/registry.ts';
import {syncCatalogWithRegistry,type CatalogStore} from '../server/tools/catalog-sync.ts';
export function syncCatalog(store:CatalogStore,apply=false){
 return syncCatalogWithRegistry(store,toolPages,apply);
}
