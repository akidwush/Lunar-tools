export interface SiteSettings {
 name:string; logo:string; favicon?:string; banner:string; video:string; about:string; support:string;
 links:{label:string;url:string}[]; maintenance:boolean; maintenanceMessage:string;
}
export type SettingsRow={config:Partial<SiteSettings>;version:number};
export type Announcement={id:string;title:string;body:string;status:'draft'|'active'|'archived';starts_at:string;ends_at:string|null;version:number};
export type PublicAnnouncement=Pick<Announcement,'id'|'title'|'body'|'starts_at'|'version'>;
export type Feedback={id:string;kind:'feedback'|'bug';message:string;status:'new'|'reviewing'|'resolved';version:number;created_at:string};
export type Overview={users:{total:number;vipActive:number;vipExpired:number;suspended:number};tools:{active:number;inactive:number;maintenance:number};categories:{active:number;inactive:number};service:{database:'reachable';maintenance:boolean}};
export type AuditEntry={id:number;actor:string|null;action:string;entity_id:string;created_at:string};
export type Listing<T>={items:T[];page:number;hasMore:boolean};
