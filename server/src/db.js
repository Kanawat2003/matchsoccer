import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const file = 'C:/matchsoccer/server/data/porsball.db'
mkdirSync(dirname(file), { recursive: true })
const db = new Database(file)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

db.exec(`
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'player', points INTEGER NOT NULL DEFAULT 0,
 wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 auth_version INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS venues (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, area TEXT NOT NULL,
 address TEXT NOT NULL, rating REAL NOT NULL DEFAULT 0, price_per_hour INTEGER NOT NULL,
 roof INTEGER NOT NULL DEFAULT 0, field_types TEXT NOT NULL DEFAULT '5v5,7v7',
 owner_id INTEGER REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS bookings (
 id INTEGER PRIMARY KEY AUTOINCREMENT, venue_id INTEGER NOT NULL REFERENCES venues(id),
 user_id INTEGER NOT NULL REFERENCES users(id), booking_date TEXT NOT NULL,
 start_time TEXT NOT NULL, end_time TEXT NOT NULL, total_price INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'confirmed', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS matches (
 id INTEGER PRIMARY KEY AUTOINCREMENT, creator_id INTEGER NOT NULL REFERENCES users(id),
 venue_id INTEGER NOT NULL REFERENCES venues(id), title TEXT NOT NULL, match_date TEXT NOT NULL,
 start_time TEXT NOT NULL, fee INTEGER NOT NULL, max_players INTEGER NOT NULL,
 booking_id INTEGER REFERENCES bookings(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS match_players (
 match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
 user_id INTEGER NOT NULL REFERENCES users(id), joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(match_id,user_id)
);
CREATE TABLE IF NOT EXISTS password_resets (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
 used INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS reviews (
 id INTEGER PRIMARY KEY AUTOINCREMENT, venue_id INTEGER NOT NULL REFERENCES venues(id),
 user_id INTEGER NOT NULL REFERENCES users(id), rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
 comment TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
`)
// Older databases allowed one booking row per slot, so rebooking a cancelled slot had to overwrite
// the cancelled booking. Rebuild the table without that rule; only confirmed bookings are unique now.
const bookingsSql=db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='bookings'").get().sql
const slotRule=/,\s*UNIQUE\s*\(\s*venue_id\s*,\s*booking_date\s*,\s*start_time\s*\)/i
if(slotRule.test(bookingsSql)){
 db.pragma('foreign_keys = OFF')
 try{
  db.transaction(()=>{
   db.exec(bookingsSql.replace(slotRule,'').replace(/^CREATE TABLE\s+("?)bookings\1/i,'CREATE TABLE bookings_new'))
   db.exec('INSERT INTO bookings_new SELECT * FROM bookings; DROP TABLE bookings; ALTER TABLE bookings_new RENAME TO bookings;')
  })()
 } finally { db.pragma('foreign_keys = ON') }
}
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_confirmed_slot ON bookings(venue_id,booking_date,start_time) WHERE status='confirmed'")
try { db.exec('ALTER TABLE users ADD COLUMN auth_version INTEGER NOT NULL DEFAULT 0') } catch {}
try { db.exec('ALTER TABLE users ADD COLUMN phone TEXT') } catch {}
try { db.exec('ALTER TABLE users ADD COLUMN address TEXT') } catch {}
try { db.exec('ALTER TABLE users ADD COLUMN avatar TEXT') } catch {}
try { db.exec('ALTER TABLE users ADD COLUMN birth_date TEXT') } catch {}
try { db.exec("ALTER TABLE users ADD COLUMN position TEXT NOT NULL DEFAULT ''") } catch {}
try { db.exec("ALTER TABLE users ADD COLUMN skill_level TEXT NOT NULL DEFAULT 'beginner'") } catch {}
try { db.exec('ALTER TABLE matches ADD COLUMN booking_id INTEGER REFERENCES bookings(id)') } catch {}
try { db.exec('ALTER TABLE matches ADD COLUMN open_for_join INTEGER NOT NULL DEFAULT 0') } catch {}
try { db.exec('ALTER TABLE matches ADD COLUMN end_time TEXT') } catch {}
try { db.exec('UPDATE matches SET end_time=(SELECT b.end_time FROM bookings b WHERE b.id=matches.booking_id) WHERE end_time IS NULL') } catch {}
try { db.exec("CREATE TABLE IF NOT EXISTS match_attendance (id INTEGER PRIMARY KEY AUTOINCREMENT,match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,status TEXT NOT NULL DEFAULT 'pending',checked_in_at TEXT,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(match_id,user_id));") } catch {}
try { db.exec("CREATE TABLE IF NOT EXISTS user_reliability (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,attended_count INTEGER NOT NULL DEFAULT 0,cancelled_count INTEGER NOT NULL DEFAULT 0,no_show_count INTEGER NOT NULL DEFAULT 0,reliability_score INTEGER NOT NULL DEFAULT 100,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);") } catch {}
try { db.exec('ALTER TABLE user_reliability ADD COLUMN reliability_score INTEGER NOT NULL DEFAULT 100') } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_user_reliability_score ON user_reliability(reliability_score)') } catch {}


const venueSeed = [
 [1,'Goal Arena Rama 9','พระราม 9 ห่าง 2.3 กม.','ถนนพระราม 9 กรุงเทพฯ',4.8,1200,1,'5v5,7v7'],
 [2,'SoccerPro Ladprao','ลาดพร้าว ห่าง 4.1 กม.','ลาดพร้าว กรุงเทพฯ',4.6,900,1,'5v5,7v7'],
 [3,'Kick Off Stadium','รัชดา ห่าง 6.3 กม.','รัชดา กรุงเทพฯ',4.7,1000,0,'5v5,7v7,11v11']
]
const count = db.prepare('SELECT COUNT(*) AS n FROM venues').get().n
if (!count) {
 const add=db.prepare('INSERT INTO venues (id,name,area,address,rating,price_per_hour,roof,field_types) VALUES (?,?,?,?,?,?,?,?)')
 for(const row of venueSeed) add.run(...row)
}
// Repair any existing database whose venue text was saved with broken encoding.
const repair=db.prepare('UPDATE venues SET name=?,area=?,address=?,rating=?,price_per_hour=?,roof=?,field_types=? WHERE id=?')
for(const [id,name,area,address,rating,price,roof,fields] of venueSeed) repair.run(name,area,address,rating,price,roof,fields,id)

try { db.exec(`CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,type TEXT NOT NULL,title TEXT NOT NULL,message TEXT NOT NULL,read INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);`) } catch {}

try { db.exec(`
CREATE TABLE IF NOT EXISTS split_bills (
 id INTEGER PRIMARY KEY AUTOINCREMENT, booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
 owner_user_id INTEGER NOT NULL REFERENCES users(id), total_amount INTEGER NOT NULL, share_count INTEGER NOT NULL,
 share_amount INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS split_bill_members (
 id INTEGER PRIMARY KEY AUTOINCREMENT, split_bill_id INTEGER NOT NULL REFERENCES split_bills(id) ON DELETE CASCADE,
 name TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0, paid_at TEXT, amount INTEGER NOT NULL DEFAULT 0, member_token_hash TEXT
);`) } catch (error) { console.error('split bill migration failed', error) }
try { db.exec('ALTER TABLE split_bill_members ADD COLUMN amount INTEGER NOT NULL DEFAULT 0') } catch {}
try { db.exec('ALTER TABLE split_bill_members ADD COLUMN member_token_hash TEXT') } catch {}
try { db.exec('UPDATE split_bill_members SET amount=(SELECT share_amount FROM split_bills WHERE split_bills.id=split_bill_members.split_bill_id) WHERE amount=0') } catch {}

try { db.exec(`
CREATE INDEX IF NOT EXISTS idx_bookings_user_status_date ON bookings(user_id,status,booking_date,start_time);
CREATE INDEX IF NOT EXISTS idx_bookings_venue_date_start ON bookings(venue_id,booking_date,start_time);
CREATE INDEX IF NOT EXISTS idx_matches_creator_date ON matches(creator_id,match_date,start_time);
CREATE INDEX IF NOT EXISTS idx_matches_booking ON matches(booking_id);
CREATE INDEX IF NOT EXISTS idx_match_players_user ON match_players(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created ON notifications(user_id,read,created_at);
CREATE INDEX IF NOT EXISTS idx_password_resets_user_used_created ON password_resets(user_id,used,created_at);
CREATE INDEX IF NOT EXISTS idx_split_bills_booking_status ON split_bills(booking_id,status);
CREATE INDEX IF NOT EXISTS idx_split_bill_members_bill_paid ON split_bill_members(split_bill_id,paid);
`) } catch (error) { console.error('index migration failed', error) }

try { db.exec("CREATE TABLE IF NOT EXISTS point_events (id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,event_key TEXT NOT NULL,points INTEGER NOT NULL,description TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(user_id,event_key)); CREATE INDEX IF NOT EXISTS idx_point_events_user ON point_events(user_id,created_at);") } catch {}
try { db.exec("CREATE TABLE IF NOT EXISTS friend_requests (id INTEGER PRIMARY KEY AUTOINCREMENT,sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,receiver_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,status TEXT NOT NULL DEFAULT 'pending',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(sender_id,receiver_id)); CREATE TABLE IF NOT EXISTS friendships (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,friend_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,friend_id)); CREATE TABLE IF NOT EXISTS teams (id INTEGER PRIMARY KEY AUTOINCREMENT,owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP); CREATE TABLE IF NOT EXISTS team_members (team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(team_id,user_id)); CREATE INDEX IF NOT EXISTS idx_friend_requests_receiver ON friend_requests(receiver_id,status); CREATE INDEX IF NOT EXISTS idx_friendships_user ON friendships(user_id,friend_id); CREATE INDEX IF NOT EXISTS idx_team_members_user ON team_members(user_id,team_id);") } catch {}
try { db.exec("ALTER TABLE matches ADD COLUMN team_id INTEGER REFERENCES teams(id)") } catch {}
try { db.exec("CREATE TABLE IF NOT EXISTS team_match_invites (id INTEGER PRIMARY KEY AUTOINCREMENT,match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,status TEXT NOT NULL DEFAULT 'pending',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(match_id,user_id)); CREATE INDEX IF NOT EXISTS idx_team_match_invites_user ON team_match_invites(user_id,status);") } catch {}
try { db.exec("CREATE TABLE IF NOT EXISTS team_invitations (id INTEGER PRIMARY KEY AUTOINCREMENT,team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,inviter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,status TEXT NOT NULL DEFAULT 'pending',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(team_id,user_id)); CREATE INDEX IF NOT EXISTS idx_team_invitations_user ON team_invitations(user_id,status); CREATE INDEX IF NOT EXISTS idx_team_invitations_team ON team_invitations(team_id,status);") } catch {}
// Cancellation and refund workflow (direct transfer between customer and venue owner).
try { db.exec("ALTER TABLE users ADD COLUMN refund_suspended INTEGER NOT NULL DEFAULT 0") } catch {}
try { db.exec("ALTER TABLE refund_requests ADD COLUMN payment_claimed INTEGER NOT NULL DEFAULT 0") } catch {}
try { db.exec(`CREATE TABLE IF NOT EXISTS refund_requests (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 booking_id INTEGER NOT NULL UNIQUE REFERENCES bookings(id),
 customer_id INTEGER NOT NULL REFERENCES users(id),
 owner_id INTEGER REFERENCES users(id),
 bank_name TEXT NOT NULL, account_name TEXT NOT NULL, account_number TEXT NOT NULL,
 account_type TEXT NOT NULL, bank_branch TEXT NOT NULL DEFAULT '', contact_phone TEXT NOT NULL DEFAULT '',
 refund_amount INTEGER NOT NULL DEFAULT 0, policy_percent INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'pending', due_at TEXT NOT NULL,
 slip_data_url TEXT, slip_amount INTEGER, transfer_reference TEXT, owner_note TEXT NOT NULL DEFAULT '',
 submitted_at TEXT, verified_at TEXT, verified_by INTEGER REFERENCES users(id),
 overdue_notified INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
); CREATE INDEX IF NOT EXISTS idx_refund_requests_owner_status_due ON refund_requests(owner_id,status,due_at); CREATE INDEX IF NOT EXISTS idx_refund_requests_customer_created ON refund_requests(customer_id,created_at);`) } catch (error) { console.error('refund schema migration failed', error) }
try { db.exec("ALTER TABLE refund_requests ADD COLUMN payment_claimed INTEGER NOT NULL DEFAULT 0") } catch {}
// Slots rebooked before the change above share one row with the earlier cancellation's refund.
// Give each such refund its own cancelled booking, so the current booking can be cancelled too.
db.transaction(()=>{
 const shared=db.prepare("SELECT rr.id refund_id,rr.customer_id,rr.created_at,b.id,b.venue_id,b.booking_date,b.start_time,b.end_time,b.total_price FROM refund_requests rr JOIN bookings b ON b.id=rr.booking_id WHERE b.status='confirmed'").all()
 for(const r of shared){
  const old=db.prepare("INSERT INTO bookings(venue_id,user_id,booking_date,start_time,end_time,total_price,status,created_at) VALUES(?,?,?,?,?,?,'cancelled',?)").run(r.venue_id,r.customer_id,r.booking_date,r.start_time,r.end_time,r.total_price,r.created_at)
  db.prepare('UPDATE refund_requests SET booking_id=? WHERE id=?').run(Number(old.lastInsertRowid),r.refund_id)
 }
})()
export default db

try { db.exec("ALTER TABLE venues ADD COLUMN review_status TEXT NOT NULL DEFAULT 'approved'") } catch {}
try { db.exec("ALTER TABLE venues ADD COLUMN review_note TEXT NOT NULL DEFAULT ''") } catch {}
try { db.exec("ALTER TABLE venues ADD COLUMN submitted_at TEXT") } catch {}
try { db.exec("ALTER TABLE venues ADD COLUMN reviewed_at TEXT") } catch {}
try { db.exec("ALTER TABLE venues ADD COLUMN reviewed_by INTEGER REFERENCES users(id)") } catch {}
try { db.exec("CREATE TABLE IF NOT EXISTS venue_reviews (id INTEGER PRIMARY KEY AUTOINCREMENT,venue_id INTEGER NOT NULL REFERENCES venues(id) ON DELETE CASCADE,actor_user_id INTEGER NOT NULL REFERENCES users(id),action TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)") } catch {}
try { db.exec("CREATE INDEX IF NOT EXISTS idx_venues_review_status ON venues(review_status,submitted_at)") } catch {}
try { db.exec("CREATE INDEX IF NOT EXISTS idx_venue_reviews_venue ON venue_reviews(venue_id,created_at)") } catch {}

try { db.exec("CREATE TABLE IF NOT EXISTS match_results (id INTEGER PRIMARY KEY AUTOINCREMENT,match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,team_a_score INTEGER NOT NULL,opponent_name TEXT NOT NULL,team_b_score INTEGER NOT NULL,submitted_by INTEGER NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(match_id)); CREATE INDEX IF NOT EXISTS idx_match_results_match ON match_results(match_id)") } catch {}
try { db.exec("CREATE TABLE IF NOT EXISTS match_reminders (id INTEGER PRIMARY KEY AUTOINCREMENT,match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,hours_before INTEGER NOT NULL,sent_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(match_id,user_id,hours_before)); CREATE INDEX IF NOT EXISTS idx_match_reminders_match ON match_reminders(match_id,user_id,hours_before)") } catch {}
try { db.exec("CREATE TABLE IF NOT EXISTS audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT,actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,action TEXT NOT NULL,entity_type TEXT NOT NULL,entity_id INTEGER,metadata TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP); CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type,entity_id,created_at); CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_user_id,created_at);") } catch {}
// Facility/field model: one owner can manage a venue location with many playable fields.
try { db.exec(`CREATE TABLE IF NOT EXISTS facilities (id INTEGER PRIMARY KEY AUTOINCREMENT,owner_id INTEGER NOT NULL REFERENCES users(id),name TEXT NOT NULL,address TEXT NOT NULL,phone TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',image TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`) } catch {}
try { db.exec('ALTER TABLE venues ADD COLUMN facility_id INTEGER REFERENCES facilities(id)') } catch {}
try { db.exec("ALTER TABLE venues ADD COLUMN image TEXT") } catch {}
try { db.exec("ALTER TABLE venues ADD COLUMN service_status TEXT NOT NULL DEFAULT 'active'") } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_facilities_owner ON facilities(owner_id,id)') } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_venues_facility ON venues(facility_id,id)') } catch {}
try { db.exec("CREATE INDEX IF NOT EXISTS idx_venues_service_status ON venues(service_status,review_status)") } catch {}

// Backfill existing standalone venues into their own facilities without changing booking IDs.
try {
 const existing=db.prepare('SELECT id,owner_id,name,address,facility_id FROM venues WHERE facility_id IS NULL').all()
 const addFacility=db.prepare('INSERT INTO facilities(owner_id,name,address) VALUES(?,?,?)')
 const setFacility=db.prepare('UPDATE venues SET facility_id=? WHERE id=?')
 for(const v of existing){
  if(!v.owner_id) continue
  const f=addFacility.run(v.owner_id,v.name,v.address)
  setFacility.run(Number(f.lastInsertRowid),v.id)
 }
} catch (error) { console.error('facility backfill failed', error) }


// Store catalog and order tables. This migration is additive; existing booking tables and IDs are untouched.
try { db.exec(`
CREATE TABLE IF NOT EXISTS store_products (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 category TEXT NOT NULL DEFAULT 'อื่นๆ',
 description TEXT NOT NULL DEFAULT '',
 price INTEGER NOT NULL CHECK(price>=0),
 image TEXT,
 active INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_store_products_active ON store_products(active,category,id);
CREATE TABLE IF NOT EXISTS store_orders (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 user_id INTEGER NOT NULL REFERENCES users(id),
 venue_id INTEGER NOT NULL REFERENCES venues(id),
 fulfillment TEXT NOT NULL CHECK(fulfillment IN ('delivery_request','pickup')),
 delivery_point TEXT NOT NULL DEFAULT '',
 customer_note TEXT NOT NULL DEFAULT '',
 subtotal INTEGER NOT NULL,
 delivery_fee INTEGER NOT NULL DEFAULT 0,
 total INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending',
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS store_order_items (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 order_id INTEGER NOT NULL REFERENCES store_orders(id) ON DELETE CASCADE,
 product_id INTEGER REFERENCES store_products(id) ON DELETE SET NULL,
 product_name TEXT NOT NULL,
 unit_price INTEGER NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity > 0),
 line_total INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_store_orders_user ON store_orders(user_id,created_at);
CREATE INDEX IF NOT EXISTS idx_store_orders_venue ON store_orders(venue_id,status,created_at);
`) } catch (error) { console.error('store schema migration failed', error) }

try {
 const n=db.prepare('SELECT COUNT(*) n FROM store_products').get().n
 if(!n){
  const add=db.prepare('INSERT INTO store_products(owner_id,name,category,description,price,image) VALUES(NULL,?,?,?,?,?)')
  add.run('น้ำเปล่า','เครื่องดื่ม','น้ำดื่มเย็น สดชื่น',10,'/store-products/water.jpg')
  add.run('น้ำสปอนเซอร์','เครื่องดื่ม','เครื่องดื่มเกลือแร่ เติมพลังระหว่างเล่น',15,'/store-products/sponsor.jpg')
  add.run('ขนม','ของว่าง','ของว่างทานเล่นหลังออกกำลังกาย',20,'/store-products/snack.jpeg')
 }
} catch (error) { console.error('store product seed failed', error) }


// Knockout tournament mode - additive migration; existing MatchSoccer tables are untouched.
try {
 db.exec(`
 CREATE TABLE IF NOT EXISTS tournaments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  organizer_id INTEGER NOT NULL REFERENCES users(id),
  team_limit INTEGER NOT NULL CHECK(team_limit BETWEEN 2 AND 128),
  players_per_side INTEGER NOT NULL CHECK(players_per_side IN (7,11)),
  status TEXT NOT NULL DEFAULT 'in_progress',
  champion_team_id INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
 );
 CREATE TABLE IF NOT EXISTS tournament_teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  seed_no INTEGER NOT NULL,
  UNIQUE(tournament_id,name),
  UNIQUE(tournament_id,seed_no)
 );
 CREATE TABLE IF NOT EXISTS tournament_matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tournament_id INTEGER NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  round_no INTEGER NOT NULL,
  match_no INTEGER NOT NULL,
  team_a_id INTEGER REFERENCES tournament_teams(id),
  team_b_id INTEGER REFERENCES tournament_teams(id),
  winner_team_id INTEGER REFERENCES tournament_teams(id),
  UNIQUE(tournament_id,round_no,match_no)
 );
 CREATE INDEX IF NOT EXISTS idx_tournament_matches ON tournament_matches(tournament_id,round_no,match_no);
 CREATE INDEX IF NOT EXISTS idx_tournaments_organizer ON tournaments(organizer_id,status,created_at);
 `)
} catch(error) { console.error('tournament schema migration failed',error) }

// Upgrade the earlier 8/16/32-team restriction while preserving any existing tournament records.
try {
 const sql=db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='tournaments'").get()?.sql||''
 if(/CHECK\s*\(\s*team_limit\s+IN\s*\(\s*8\s*,\s*16\s*,\s*32/i.test(sql) || /CHECK\s*\(\s*players_per_side\s+IN\s*\(\s*7\s*,\s*12/i.test(sql)){
  db.pragma('foreign_keys = OFF')
  db.exec("BEGIN; CREATE TABLE tournaments_new (id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,organizer_id INTEGER NOT NULL REFERENCES users(id),team_limit INTEGER NOT NULL CHECK(team_limit BETWEEN 2 AND 128),players_per_side INTEGER NOT NULL CHECK(players_per_side IN (7,11)),status TEXT NOT NULL DEFAULT 'in_progress',champion_team_id INTEGER,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP); INSERT INTO tournaments_new SELECT * FROM tournaments; DROP TABLE tournaments; ALTER TABLE tournaments_new RENAME TO tournaments; COMMIT;")
  db.pragma('foreign_keys = ON')
 }
} catch(error) {
 try { db.exec('ROLLBACK') } catch {}
 db.pragma('foreign_keys = ON')
 console.error('tournament team-count migration failed',error)
}

