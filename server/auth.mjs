import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { check, textField, enumField, audit } from './domain.mjs';
import { uid, stamp, seedLab } from './seed.mjs';
const scrypt=promisify(scryptCallback);
const digest=value=>createHash('sha256').update(value).digest('hex');
const publicUser=u=>({id:u.id,name:u.name,email:u.email});
// 0.17.0부터 가입 · 로그인 단계가 없습니다. 처음 온 사람은 체험용 계정(게스트)을 받아 예시 연구실 사본으로 바로 들어갑니다.
// 공개 데모에서는 체험 자리 수에 상한이 있고, 게스트의 연구실은 하루 뒤에 지웁니다. 가입 · 로그인 경로는 점검 스크립트를 위해 남겨 둡니다.
const GUEST_HOURS=24;
export function createAuth(store,{pub=false,maxLabs=30}={}) {
  const db=store.db;
  db.exec('CREATE TABLE IF NOT EXISTS guests(user_id TEXT PRIMARY KEY,created_at INTEGER NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,name TEXT NOT NULL,password_hash TEXT NOT NULL,salt TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires_at INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS invitations(token_hash TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,email TEXT NOT NULL,role TEXT NOT NULL,expires_at INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);');
  const email=value=>{const e=textField(value,'이메일',200).toLowerCase();check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e),'이메일 주소를 확인해 주세요.');return e;};
  const password=value=>{check(typeof value==='string'&&value.length>=12&&value.length<=200,'비밀번호는 12~200자로 입력해 주세요.');return value;};
  function session(user,hours=168) {
    const token=randomBytes(32).toString('hex');
    db.prepare('DELETE FROM sessions WHERE expires_at<?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token),user.id,Date.now()+hours*3600000);
    return {user:publicUser(user),token};
  }
  function permission(w,user,write=false) {
    const a=w.access?.find(a=>a.userId===user.id);
    check(a,'이 연구실에 접근할 권한이 없습니다.',403);
    if(write)check(a.role!=='viewer','열람 권한으로는 기록을 수정할 수 없습니다.',403);
    return a;
  }
  function grant(w,user,role) {
    if(w.access?.some(a=>a.userId===user.id))return;
    w.access ||= [];
    const m={id:uid(),name:user.name,role:role==='owner'?'연구실 관리자':'연구원',color:['violet','blue','rose','teal'][w.members.length%4],userId:user.id};
    w.members.push(m);w.access.push({userId:user.id,memberId:m.id,role});
  }
  // 게스트 한 명과 그 사람만 쓰던 연구실을 지웁니다.
  function drop(userId) {
    for(const s of store.list())if(s.users.length===1&&s.users[0]===userId)store.remove(s.id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);db.prepare('DELETE FROM users WHERE id=?').run(userId);db.prepare('DELETE FROM guests WHERE user_id=?').run(userId);
  }
  // 하루가 지난 게스트를 지웁니다.
  function sweep() {
    for(const g of db.prepare('SELECT user_id FROM guests WHERE created_at<?').all(Date.now()-GUEST_HOURS*3600000))drop(g.user_id);
  }
  function room() {
    if(!pub)return;
    sweep();
    check(store.count()<maxLabs,'지금은 체험 자리가 모두 찼습니다. 잠시 뒤에 다시 와 주세요.',503);
  }
  // 예시 연구실은 한 번만 만들고, 사람마다 그 사본을 줍니다(고침 15). 기록(온톨로지)은 누가 고치기 전까지 같은 것을 함께 씁니다(server/store.mjs).
  let model=null;
  function copyLab() {
    if(!model){const {onto,...rest}=seedLab();model={rest,onto:store.settleOnto(onto)};}
    return {...structuredClone(model.rest),id:uid(),onto:model.onto};
  }
  function provision(user,first) {
    let claimed=false;
    if(first&&!pub)for(const summary of store.list()){
      if(!summary.users.length){store.update(summary.id,current=>grant(current,user,'owner'));claimed=true;}
    }
    // 예시 연구실을 받지 못한 사람에게는 자기 사본을 만들어 줍니다. 다른 사람의 확인·승인과 섞이지 않습니다.
    if(!claimed){const demo=copyLab();grant(demo,user,'owner');store.insert(demo);}
  }
  function accept(user,token) {
    check(typeof token==='string'&&/^[a-f0-9]{64}$/.test(token),'초대 링크를 확인해 주세요.',400);
    const i=db.prepare('SELECT * FROM invitations WHERE token_hash=?').get(digest(token));
    check(i&&!i.used&&i.expires_at>Date.now(),'초대가 만료되었거나 이미 사용되었습니다.',410);
    check(i.email===user.email,'초대받은 이메일 계정으로 로그인해 주세요.',403);
    store.update(i.workspace_id,w=>{grant(w,user,i.role);const a=permission(w,user);audit(w,a.memberId,null,'구성원 참여',user.name);db.prepare('UPDATE invitations SET used=1 WHERE token_hash=?').run(digest(token));});
    return i.workspace_id;
  }
  return {
    permission,grant,accept,sweep,copyLab,
    isGuest:user=>!!db.prepare('SELECT 1 FROM guests WHERE user_id=?').get(user.id),
    getUser(req) {
      const token=req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith('labbing_session='))?.slice(16);
      if(!token)return null;
      const u=db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?').get(digest(token),Date.now());
      return u?publicUser(u):null;
    },
    // 체험용 계정: 이메일도 비밀번호도 받지 않는 하루짜리 계정입니다. 예시 연구실 사본을 받습니다(공개 데모 · 로컬 모두).
    guest() {
      sweep();
      room();
      const id=uid(),user={id,name:'둘러보는 분',email:'guest-'+id+'@guest.invalid'};
      db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(user.id,user.email,user.name,'','');
      db.prepare('INSERT INTO guests VALUES(?,?)').run(user.id,Date.now());
      provision(user,false);
      return session(user,GUEST_HOURS);
    },
    async register(p) {
      const e=email(p.email),name=textField(p.name,'이름',60),pass=password(p.password);
      room();
      check(!db.prepare('SELECT id FROM users WHERE email=?').get(e),'등록할 수 없는 이메일입니다. 로그인하거나 다른 이메일을 사용해 주세요.',409);
      const salt=randomBytes(16).toString('hex'),hash=(await scrypt(pass,salt,64)).toString('hex');
      const user={id:uid(),name,email:e};
      // Re-check after asynchronous password hashing.
      check(!db.prepare('SELECT id FROM users WHERE email=?').get(e),'등록할 수 없는 이메일입니다.',409);
      const first=Number(db.prepare('SELECT COUNT(*) n FROM users').get().n)===0;
      db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(user.id,e,name,hash,salt);
      provision(user,first);
      return session(user);
    },
    async login(p) {
      const e=email(p.email),pass=typeof p.password==='string'?p.password:'';
      check(pass.length<=200,'이메일 또는 비밀번호를 확인해 주세요.',401);
      const u=db.prepare('SELECT * FROM users WHERE email=?').get(e);
      const candidate=await scrypt(pass,u?.salt||'constant-invalid-user-salt',64);
      // 게스트 계정에는 비밀번호가 없어 로그인할 수 없습니다.
      check(u&&u.password_hash&&timingSafeEqual(candidate,Buffer.from(u.password_hash,'hex')),'이메일 또는 비밀번호를 확인해 주세요.',401);
      return session(u);
    },
    // 게스트가 '처음 상태로'를 누르면 그 사람의 연구실 사본까지 바로 지웁니다(체험 자리를 비워 둡니다).
    logout(req) {
      const token=req.headers.cookie?.split(';').map(v=>v.trim()).find(v=>v.startsWith('labbing_session='))?.slice(16);
      if(!token)return;
      const s=db.prepare('SELECT user_id FROM sessions WHERE token_hash=?').get(digest(token));
      db.prepare('DELETE FROM sessions WHERE token_hash=?').run(digest(token));
      if(s&&db.prepare('SELECT 1 FROM guests WHERE user_id=?').get(s.user_id))drop(s.user_id);
    },
    async changePassword(user,p){
      const u=db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
      check(typeof p.currentPassword==='string'&&p.currentPassword.length<=200,'현재 비밀번호를 확인해 주세요.',400);
      const old=await scrypt(p.currentPassword,u.salt,64);
      check(timingSafeEqual(old,Buffer.from(u.password_hash,'hex')),'현재 비밀번호를 확인해 주세요.',403);
      const salt=randomBytes(16).toString('hex'),hash=(await scrypt(password(p.password),salt,64)).toString('hex');
      db.prepare('UPDATE users SET password_hash=?,salt=? WHERE id=?').run(hash,salt,user.id);
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
      return session(user);
    },
    invite(w,user,p) {
      const a=permission(w,user);check(a.role==='owner','관리자만 초대할 수 있습니다.',403);
      const role=enumField(p.role,['editor','viewer'],'초대 권한'),e=email(p.email),token=randomBytes(32).toString('hex');
      const expiresAt=Date.now()+7*86400000;
      db.prepare('INSERT INTO invitations VALUES(?,?,?,?,?,0)').run(digest(token),w.id,e,role,expiresAt);
      store.update(w.id,current=>audit(current,a.memberId,null,'초대 생성',e+' · '+role));
      return {token,expiresAt,email:e,role};
    },
    invitations(w,user){
      check(permission(w,user).role==='owner','관리자만 초대를 관리할 수 있습니다.',403);
      return db.prepare('SELECT token_hash AS id,email,role,expires_at AS expiresAt FROM invitations WHERE workspace_id=? AND used=0 AND expires_at>? ORDER BY expires_at DESC').all(w.id,Date.now());
    },
    revoke(w,user,id){
      const a=permission(w,user);check(a.role==='owner','관리자만 초대를 취소할 수 있습니다.',403);
      const found=db.prepare('SELECT token_hash FROM invitations WHERE workspace_id=? AND token_hash=?').get(w.id,id);
      check(found,'초대를 찾을 수 없습니다.',404);
      store.update(w.id,current=>{db.prepare('UPDATE invitations SET used=1 WHERE token_hash=?').run(id);audit(current,a.memberId,null,'초대 취소','미사용 초대 링크 취소');});
    },
    changeRole(w,user,p) {
      check(permission(w,user).role==='owner','관리자만 권한을 변경할 수 있습니다.',403);
      const target=w.access.find(a=>a.userId===p.userId);
      check(target&&target.role!=='owner','관리자 계정은 여기에서 변경할 수 없습니다.');
      const role=enumField(p.role,['editor','viewer','remove'],'권한');
      store.update(w.id,current=>{
        if(role==='remove')current.access=current.access.filter(a=>a.userId!==p.userId);
        else current.access.find(a=>a.userId===p.userId).role=role;
        audit(current,permission(current,user).memberId,null,'접근 권한 변경',role);
      });
    }
  };
}
