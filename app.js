(async () => {
'use strict';
const SB_URL='https://iyruntclrswoqzmctany.supabase.co';
const SB_KEY='sb_publishable_O8CHxnkT8dDrEtmTAkZ1tw_V9uq1MBF';
const root=document.querySelector('#root'),dlg=document.querySelector('#dialog'),dialogContent=document.querySelector('#dialogContent');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let weeklyGoal=60, participationResetAt=null;
const goalLabel=()=>weeklyGoal.toLocaleString('pt-BR')+'%';
let sb,user=null,profile=null,bosses=[],members=[],events=[],submissions=[],page='Painel',selectedFile=null,previewUrl=null,refreshing=false;
const id=()=>crypto.randomUUID();
const error=e=>{console.error(e);alert(e?.message||String(e));};
const button=(action,label,value='',cls='')=>'<button type="button" class="'+cls+'" data-action="'+esc(action)+'" data-value="'+esc(value)+'">'+label+'</button>';
const heading=(title,desc,actions='')=>'<div class="head"><div><h1>'+title+'</h1><p>'+desc+'</p></div><div class="actions">'+actions+'</div></div>';
const panel=(title,content)=>'<section class="panel"><h2>'+title+'</h2>'+content+'</section>';
const table=(heads,rows)=>'<div class="scroll"><table><thead><tr>'+heads.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const isAdmin=()=>profile?.role==='admin'&&profile.approved;
const canClose=e=>!!(e&&profile?.approved&&(isAdmin()||e.created_by===user?.id)&&!e.closed&&new Date(e.closes_at)>Date.now());
const date=v=>new Date(v).toLocaleString('pt-BR');
const closeDialog=()=>{dlg.close();selectedFile=null;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;};
const modal=(title,body,save)=>{selectedFile=null;dialogContent.innerHTML='<h2>'+esc(title)+'</h2><form id="popup">'+body+'<div class="row"><button type="submit" class="primary">Salvar</button>'+button('cancel','Cancelar')+'</div><div class="error" id="popupError"></div></form>';dlg.showModal();document.querySelector('#popup').onsubmit=async ev=>{ev.preventDefault();const form=ev.currentTarget,submit=form.querySelector('button[type=submit]');submit.disabled=true;try{await save(new FormData(form));closeDialog();await load()}catch(e){document.querySelector('#popupError').textContent=e.message||String(e)}finally{submit.disabled=false}}};
const field=(label,name,type='text',value='',attr='')=>'<label>'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attr+' required></label>';
const choose=(label,name,list)=>'<label>'+esc(label)+'<select name="'+name+'" required>'+list.map(i=>'<option value="'+esc(i.id)+'">'+esc(i.name)+'</option>').join('')+'</select></label>';
const characterFields=[['Servidor','server_name'],['Classe','character_class'],['Level','character_level','number'],['Dano','damage','number'],['Defesa','defense','number'],['Acerto','accuracy','number'],['Power','power','number']];
function characterForm(p={}){return characterFields.map(([label,key,type])=>field(label,key,type||'text',p[key]??'',type?'min="0" step="1" max="'+(key==='power'?999999999999:999999999)+'"':'maxlength="80"')).join('')+'<label>Ascensão<select name="ascension" required><option value="">Selecione</option>'+['Sem ascensão',...Array.from({length:10},(_,i)=>(i+1)+'ª Ascensão')].map(v=>'<option '+(p.ascension===v?'selected':'')+' value="'+esc(v)+'">'+esc(v)+'</option>').join('')+'</select></label>'}
function characterData(f){const data={};for(const [label,key,type] of characterFields){const v=String(f.get(key)??'').trim();if(!v)throw Error('Preencha '+label);data[key]=type?Number(v):v;if(type&&(!Number.isSafeInteger(data[key])||data[key]<0||data[key]>(key==='power'?999999999999:999999999)))throw Error('Valor inválido: '+label)}data.ascension=String(f.get('ascension')||'');if(!data.ascension)throw Error('Selecione a ascensão');return data}
async function init(){
if(!window.supabase?.createClient){root.innerHTML='<div class="auth-page"><div class="auth-card">Falha ao carregar a biblioteca. Atualize a página.</div></div>';return}
sb=window.supabase.createClient(SB_URL,SB_KEY);
const {data:{session}}=await sb.auth.getSession();user=session?.user||null;
sb.auth.onAuthStateChange((event,s)=>{const next=s?.user||null;if(event==='PASSWORD_RECOVERY'){setTimeout(()=>modal('Definir nova senha',field('Nova senha','password','password','','minlength="6"'),async f=>{const res=await sb.auth.updateUser({password:String(f.get('password'))});if(res.error)throw res.error}),0)}if(next?.id!==user?.id){user=next;setTimeout(()=>load().catch(error),0)}});
await load();
setInterval(()=>{if(user&&!dlg.open)load(true).catch(console.error)},5000);
setInterval(updateCountdowns,1000);
}
function authUI(mode='login',message=''){
root.innerHTML='<div class="auth-page"><div class="auth-card"><div class="brand">✦ Night Crows</div><p>Sistema de presenças da guilda</p><h1>'+(mode==='signup'?'Criar conta':mode==='reset'?'Recuperar senha':'Entrar')+'</h1><p>Use seu e-mail para acessar.</p><form id="authForm">'+(mode==='signup'?field('Nickname','display_name','text','','maxlength="60"')+characterForm():'')+field('E-mail','email','email')+(mode!=='reset'?field('Senha','password','password','','minlength="6"'):'')+'<button class="primary">'+(mode==='signup'?'Cadastrar':mode==='reset'?'Enviar link':'Entrar')+'</button><div class="'+(message?'ok':'')+'" id="authMsg">'+esc(message)+'</div></form><div class="row" style="margin-top:16px">'+button('login','Entrar')+button('signup','Criar cadastro')+button('reset','Esqueci minha senha')+'</div></div></div>';
document.querySelector('#authForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget),out=document.querySelector('#authMsg');out.className='muted';out.textContent='Processando...';let result;if(mode==='signup'){result=await sb.auth.signUp({email:String(f.get('email')).trim(),password:String(f.get('password')),options:{data:{display_name:String(f.get('display_name')).trim(),...characterData(f)},emailRedirectTo:location.origin+location.pathname}})}else if(mode==='reset'){result=await sb.auth.resetPasswordForEmail(String(f.get('email')).trim(),{redirectTo:location.origin+location.pathname})}else{result=await sb.auth.signInWithPassword({email:String(f.get('email')).trim(),password:String(f.get('password'))})}if(result.error){out.className='error';out.textContent=result.error.message;return}if(mode==='signup'){out.className='ok';out.textContent='Cadastro enviado. Se necessário, confirme o e-mail. Sua conta precisará da aprovação do administrador.'}else if(mode==='reset'){out.className='ok';out.textContent='Se o e-mail existir, você receberá instruções de recuperação.'}else await load()};
}
async function load(silent=false){
if(refreshing)return;refreshing=true;
try{
if(!user){profile=null;authUI();return}
const p=await sb.from('profiles').select('*').eq('id',user.id).maybeSingle();if(p.error)throw p.error;profile=p.data;
if(!profile){root.innerHTML='<div class="auth-page"><div class="auth-card"><h2>Preparando cadastro</h2><p>Atualize a página caso esta mensagem persista.</p>'+button('retry','Tentar novamente')+'</div></div>';return}
if(!profile.approved){root.innerHTML='<div class="auth-page"><div class="auth-card"><div class="brand">✦ Night Crows</div><h1>'+({rejected:'Cadastro recusado',removed:'Acesso removido'}[profile.access_state]||'Cadastro pendente')+'</h1><p>Olá, '+esc(profile.display_name)+'. '+(profile.access_state==='removed'||profile.access_state==='rejected'?'Seu acesso não está liberado. Entre em contato com a administração.':'Um administrador precisa aprovar seu acesso.')+'</p><div class="row">'+button('retry','Atualizar status')+button('logout','Sair')+'</div></div></div>';return}
const [g,b,m,c,s]=await Promise.all([sb.from('guild_settings').select('weekly_goal,participation_reset_at').eq('id',1).single(),sb.from('bosses').select('*').order('name'),sb.from('profiles').select('id,display_name,role,approved,created_at,access_state,server_name,character_class,character_level,damage,defense,accuracy,power,ascension').order('created_at'),sb.from('checkins').select('*').order('opened_at',{ascending:false}).limit(100),sb.from('submissions').select('*').order('submitted_at',{ascending:false}).limit(500)]);
for(const q of [b,m,c,s,g])if(q.error)throw q.error;
weeklyGoal=Number(g.data.weekly_goal);participationResetAt=g.data.participation_reset_at;bosses=b.data;members=m.data;events=c.data;submissions=s.data;render();

}catch(e){if(!silent)root.innerHTML='<div class="auth-page"><div class="auth-card"><h2>Não foi possível carregar</h2><p class="error">'+esc(e.message)+'</p>'+button('retry','Tentar novamente')+'</div></div>';else console.error(e)}
finally{refreshing=false}
}
const weekKey=v=>{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(v));const get=t=>Number(parts.find(p=>p.type===t).value);const d=new Date(Date.UTC(get('year'),get('month')-1,get('day')));d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10)};
const closed=()=>events.filter(e=>weekKey(e.opened_at)===weekKey(Date.now())&&(!participationResetAt||new Date(e.opened_at)>=new Date(participationResetAt)));
const score=m=>closed().filter(e=>submissions.some(s=>s.checkin_id===e.id&&s.user_id===m.id&&s.status==='approved')).reduce((n,e)=>n+e.weight,0);
const total=()=>closed().reduce((n,e)=>n+e.weight,0);
const percent=m=>closed().length?score(m)/closed().length*100:0;
const pct=m=>percent(m).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%';
const goalStatus=m=>percent(m)>=weeklyGoal?'Bateu a meta':'Abaixo da meta';
const ranked=()=>members.filter(m=>m.approved).sort((a,b)=>score(b)-score(a));
const csvCell=v=>{let t=String(v??'');if(/^[\s]*[=+\-@]|^[\t\r\n]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"'};
function exportRanking(){
if(!isAdmin())return;
const week=weekKey(Date.now()), sessions=closed().length, possible=total();
const rows=[['Posição','Jogador','Pontos obtidos','Pontos disponíveis','Sessões da semana','Participação (%)','Meta semanal','Meta exigida (%)','Semana (início)'],...ranked().map((m,i)=>[i+1,m.display_name,score(m),possible,sessions,pct(m),goalStatus(m),goalLabel(),week])];
const csv='\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n');
const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download='ranking-night-crows-'+week+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function remaining(v,now=Date.now()){const n=Math.max(0,Math.ceil((new Date(v).getTime()-now)/1000));return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':')}
function checkinNotices(){return events.filter(e=>!e.closed&&new Date(e.closes_at)>Date.now()).map(e=>{const sub=submissions.find(s=>s.checkin_id===e.id&&s.user_id===user.id);return '<section class="panel" data-checkin-notice style="border:1px solid #437e60;background:#142a23;margin-bottom:12px;padding:18px"><div class="row" style="justify-content:space-between;align-items:center;flex-wrap:wrap"><div><small style="color:#8bd9ad">● Check-in aberto</small><h2 style="margin:6px 0">'+esc(e.boss_name)+'</h2><p style="margin:0">'+esc(e.weight)+' pontos · Encerra em <strong style="font-variant-numeric:tabular-nums" data-countdown="'+esc(e.closes_at)+'">'+remaining(e.closes_at)+'</strong></p></div><div class="row" style="flex-wrap:wrap" data-checkin-actions>'+(sub?'<span class="pill">'+esc(status(sub.status))+'</span>':button('send','Enviar print',e.id,'primary'))+(canClose(e)?button('close','Encerrar check-in',e.id,'danger'):'')+'</div></div></section>'}).join('')}
function updateCountdowns(){document.querySelectorAll('[data-countdown]').forEach(el=>{const expired=new Date(el.dataset.countdown).getTime()<=Date.now();el.textContent=expired?'Encerrado':remaining(el.dataset.countdown);if(expired){const notice=el.closest('[data-checkin-notice]');const btn=notice?.querySelector('[data-action="send"]');if(btn)btn.disabled=true;}})}
function render(){
const tabs=['Painel','Presenças','Bosses','Membros'];if(isAdmin())tabs.push('Ranking','Administração');if(!tabs.includes(page))page='Painel';
root.innerHTML='<div class="app"><aside><div class="brand">✦ Night Crows</div><p>Guild check-in</p><nav>'+tabs.map(t=>'<button data-page="'+t+'" class="'+(page===t?'active':'')+'">'+t+'</button>').join('')+'</nav><hr style="border:0;border-top:1px solid #354055;margin-top:24px"><p>'+esc(profile.display_name)+'</p><small>'+(isAdmin()?'Administrador':'Membro')+'</small><div style="margin-top:12px">'+button('logout','Sair')+'</div></aside><main><div id="content"></div></main></div>';
let content='',admin=isAdmin();
if(page==='Painel'){
const mine=submissions.filter(s=>s.user_id===user.id&&closed().some(e=>e.id===s.checkin_id));
const personal=panel('Minha participação','<p>Somente você e os administradores podem consultar seu desempenho. Semana atual: segunda a domingo, horário de Brasília. Pontos aprovados ÷ sessões da semana × 100. Meta atual: '+goalLabel()+'.</p><div class="stats" style="grid-template-columns:repeat(auto-fit,minmax(145px,1fr))">'+[['Minha presença',pct(profile)],['Meus pontos',score(profile)+' / '+total()],['Presenças aprovadas',mine.filter(s=>s.status==='approved').length],['Presenças pendentes',mine.filter(s=>s.status==='pending').length],['Sessões da semana',closed().length],['M.E.',percent(profile)>=weeklyGoal?'Atingiu a meta':'Abaixo da meta']].map(([k,v])=>'<div style="background:#202632;border:1px solid var(--line);border-radius:10px;padding:16px">'+k+'<strong>'+v+'</strong></div>').join('')+'</div>');
content=heading('Painel de bosses','Acompanhe sua participação e seus check-ins.',admin?button('open','+ Abrir check-in','','primary'):'')+checkinNotices()+'<div class="stats">'+[['Bosses',bosses.filter(x=>x.active).length],['Membros',members.filter(x=>x.approved).length],['Check-ins abertos',events.filter(e=>!e.closed&&new Date(e.closes_at)>new Date()).length]].map(([k,v])=>'<div class="panel">'+k+'<strong>'+v+'</strong></div>').join('')+'</div>'+personal+panel('Minhas presenças',personalHistory());
}
if(page==='Presenças'){
const open=events.filter(e=>!e.closed&&new Date(e.closes_at)>new Date());
content=heading('Check-ins','Envie um print para confirmar sua presença.',admin?button('open','+ Abrir check-in','','primary'):'')+(open.length?'<div class="banner">Check-in disponível! Abra o evento abaixo para enviar seu print.</div>':'');
content+=events.length?events.map(e=>{const sub=submissions.find(s=>s.checkin_id===e.id&&s.user_id===user.id),active=!e.closed&&new Date(e.closes_at)>new Date(),items=submissions.filter(s=>s.checkin_id===e.id);return panel(esc(e.boss_name)+' · '+e.weight+' pontos','<p>'+date(e.opened_at)+' — '+date(e.closes_at)+' · '+(active?'Aberto':'Encerrado')+'</p><div class="row">'+(sub?'<span class="pill">Sua presença: '+esc(status(sub.status))+'</span>':active?button('send','Enviar print',e.id,'primary'):'')+(canClose(e)?button('close','Encerrar check-in',e.id,'danger'):'')+'</div>'+(admin?(items.some(s=>s.status==='pending')?'<div class="row" style="margin:12px 0">'+button('approveAll','Aprovar todos ('+items.filter(s=>s.status==='pending').length+')',e.id,'primary')+'</div>':'')+table(['Jogador','Enviado','Status','Comprovante','Avaliar'],items.map(s=>[esc(members.find(m=>m.id===s.user_id)?.display_name||'Jogador'),date(s.submitted_at),esc(status(s.status)),button('proof','Ver print',s.print_path),s.status==='pending'?button('approve','Aprovar',s.id)+button('reject','Recusar',s.id):'—'])):''))}).join(''):panel('Nenhum check-in','Ainda não há eventos cadastrados.');
}
if(page==='Bosses')content=heading('Bosses','Pesos configuráveis. Eventos antigos preservam o peso original.',admin?button('boss','+ Adicionar boss','','primary'):'')+panel('Lista de bosses',table(['Nome','Horário','Peso','Status','Ações'],bosses.map(b=>[esc(b.name),esc(b.time_label||'—'),b.weight+' pontos',b.active?'Ativo':'Inativo',admin?button('boss','Editar',b.id):'—'])));
if(page==='Membros')content=heading('Membros','Atributos dos personagens da guilda.',button('editCharacter','Editar meu personagem','','primary'))+panel('Jogadores',table(['Nickname','Servidor','Classe','Level','Dano','Defesa','Acerto','Power','Ascensão','Cargo',...(admin?['Ações']:[])],members.filter(m=>m.approved).sort((a,b)=>a.display_name.localeCompare(b.display_name)).map(m=>[esc(m.display_name),...characterFields.map(([label,key,type])=>m[key]==null||m[key]===''?'—':esc(type?Number(m[key]).toLocaleString('pt-BR'):m[key])),esc(m.ascension||'—'),esc(m.role==='admin'?'Administrador':'Membro'),...(admin?[button('editCharacter','Editar',m.id)]:[])])));
if(page==='Ranking'&&admin)content=heading('Ranking','Pontos aprovados divididos pela quantidade de sessões da semana × 100. Meta atual: '+goalLabel()+'.',button('exportRanking','Exportar planilha (CSV)','','primary'))+panel('Participação',table(['Posição','Jogador','Pontos','Presença','Meta semanal'],ranked().map((m,i)=>[i+1,esc(m.display_name),score(m)+' / '+total(),pct(m),'<span class="pill" style="color:'+(percent(m)>=weeklyGoal?'#8bd9ad':'#ff9b9b')+'">'+goalStatus(m)+'</span>'])));
if(page==='Administração'&&admin)content=heading('Administração','Aprove membros e gerencie os acessos.')+panel('Meta semanal de participação','<p>Meta atual: <strong>'+goalLabel()+'</strong></p><p>Define o percentual mínimo para atingir a meta da semana.</p>'+button('editGoal','Alterar meta','','primary'))+panel('Zerar participação','<p>Inicia um novo ciclo de pontuação para todos os membros, sem apagar o histórico.</p><p>Último reinício: '+(participationResetAt?date(participationResetAt):'Nenhum')+'</p>'+button('resetParticipation','Zerar participação','','danger'))+panel('Contas aguardando aprovação',table(['Personagem','Criado em','Ações'],members.filter(m=>m.access_state==='pending').map(m=>[esc(m.display_name),date(m.created_at),button('allow','Aprovar cadastro',m.id)+button('rejectMember','Recusar cadastro',m.id,'danger')])))+panel('Membros e cargos',table(['Jogador','Cargo','Ações'],members.filter(m=>m.approved).map(m=>[esc(m.display_name),esc(m.role),m.id===user.id?'Sua conta':button('role',m.role==='admin'?'Tornar membro':'Tornar admin',m.id)+button('removeMember','Excluir acesso',m.id,'danger')])))+panel('Cadastros recusados e removidos',table(['Jogador','Status','Ações'],members.filter(m=>['rejected','removed'].includes(m.access_state)).map(m=>[esc(m.display_name),m.access_state==='rejected'?'Recusado':'Removido',button('allow','Reativar acesso',m.id)])))+panel('Gestão de bosses','Os administradores podem editar os pontos pelo menu Bosses.');
document.querySelector('#content').innerHTML=content;
}
function personalHistory(){
const rows=submissions.filter(s=>s.user_id===user.id).sort((a,b)=>new Date(b.submitted_at)-new Date(a.submitted_at));
if(!rows.length)return '<p>Você ainda não enviou nenhum check-in.</p>';
return table(['Boss','Data do check-in','Status','Pontos obtidos'],rows.map(s=>{const e=events.find(e=>e.id===s.checkin_id);const colors={approved:'#8bd9ad',pending:'#e6c479',rejected:'#ff9b9b'};return [esc(e?.boss_name||'Boss'),date(s.submitted_at),'<span class="pill" style="color:'+(colors[s.status]||'inherit')+'">'+esc(status(s.status))+'</span>',s.status==='approved'?(e?.weight??0)+' pts':'—']}));
}
function status(s){return {pending:'Aguardando aprovação',approved:'Aprovado',rejected:'Recusado'}[s]||s}
function setProof(file){if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>5242880){document.querySelector('#proofError').textContent='Envie PNG, JPG ou WebP de até 5 MB.';return}selectedFile=file;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=URL.createObjectURL(file);document.querySelector('#proofPreview').innerHTML='<img alt="Print selecionado" class="preview" src="'+esc(previewUrl)+'"><p>'+esc(file.name||'Imagem colada')+'</p>';document.querySelector('#proofError').textContent=''}
document.addEventListener('paste',e=>{if(!dlg.open||!document.querySelector('#proofDrop'))return;const file=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith('image/'))?.getAsFile();if(file){e.preventDefault();setProof(file)}});
document.addEventListener('dragover',e=>{if(dlg.open&&document.querySelector('#proofDrop'))e.preventDefault()});
document.addEventListener('drop',e=>{if(dlg.open&&document.querySelector('#proofDrop')){e.preventDefault();setProof(e.dataTransfer.files[0])}});
document.addEventListener('change',e=>{if(e.target.id==='proofFile')setProof(e.target.files[0])});
document.addEventListener('click',async e=>{
const el=e.target.closest('button');if(!el)return;
const action=el.dataset.action, val=el.dataset.value;
if(el.dataset.page){page=el.dataset.page;render();return}
if(!action)return;
try{
if(action==='cancel'){closeDialog();return}
if(['login','signup','reset'].includes(action)){authUI(action);return}
if(action==='retry'){await load();return}
if(action==='editCharacter'&&profile?.approved){const m=val&&isAdmin()?members.find(x=>x.id===val):profile;if(!m)return;modal('Editar personagem — '+m.display_name,characterForm(m),async f=>{const q=await sb.from('profiles').update(characterData(f)).eq('id',m.id).select('id').single();if(q.error)throw q.error});return}
if(action==='resetParticipation'&&isAdmin()){if(!confirm('Zerar os pontos e a participação de TODOS os membros? Os check-ins anteriores permanecerão no histórico, mas não contarão no novo ciclo.'))return;const q=await sb.rpc('reset_participation');if(q.error)throw q.error;participationResetAt=q.data;await load();return}
if(action==='editGoal'&&isAdmin()){modal('Alterar meta semanal',field('Meta de participação (%)','goal','number',weeklyGoal,'min="0.01" max="99999.99" step="0.01"'),async f=>{const v=Number(f.get('goal'));if(!Number.isFinite(v)||v<0.01||v>99999.99)throw Error('Informe uma meta válida.');const q=await sb.from('guild_settings').update({weekly_goal:v}).eq('id',1).select('weekly_goal').single();if(q.error)throw q.error;weeklyGoal=Number(q.data.weekly_goal)});return}
if(action==='exportRanking'&&isAdmin()){exportRanking();return}
if(action==='logout'){await sb.auth.signOut();user=null;profile=null;authUI();return}
if(action==='boss'&&isAdmin()){
const b=bosses.find(x=>x.id===val);
modal(b?'Editar boss':'Novo boss',field('Nome','name','text',b?.name||'')+'<label>Horário (opcional)<input name="time_label" type="time" value="'+esc(b?.time_label||'')+'"></label>'+field('Peso','weight','number',b?.weight||10,'min="1" max="10000"')+'<label><input style="width:auto" name="active" type="checkbox" '+(!b||b.active?'checked':'')+'> Boss ativo</label>',async f=>{
const value={name:String(f.get('name')).trim(),time_label:f.get('time_label'),weight:Number(f.get('weight')),active:f.has('active')};if(!value.name||value.weight<1)throw Error('Confira os campos.');const q=b?await sb.from('bosses').update(value).eq('id',b.id):await sb.from('bosses').insert(value);if(q.error)throw q.error});return}
if(action==='open'&&isAdmin()){
modal('Abrir check-in',choose('Boss','boss',bosses.filter(x=>x.active))+field('Duração (minutos)','minutes','number',15,'min="1" max="1440"'),async f=>{const b=bosses.find(x=>x.id===f.get('boss')),min=Number(f.get('minutes'));if(!b||!Number.isInteger(min)||min<1||min>1440)throw Error('Duração inválida.');const q=await sb.from('checkins').insert({boss_id:b.id,boss_name:b.name,weight:b.weight,opened_at:new Date().toISOString(),closes_at:new Date(Date.now()+min*60000).toISOString(),created_by:user.id});if(q.error)throw q.error;page='Presenças'});return}
if(action==='send'){
const c=events.find(x=>x.id===val);if(!c||c.closed||new Date(c.closes_at)<=new Date())throw Error('Evento encerrado.');
modal('Enviar print — '+c.boss_name,'<p>Arraste um print, selecione um arquivo ou use Ctrl + V.</p><div class="drop" id="proofDrop" tabindex="0"><div id="proofPreview">📷<p>Clique para escolher uma imagem</p><small>PNG, JPG ou WebP · até 5 MB</small></div></div><input type="file" id="proofFile" accept="image/png,image/jpeg,image/webp" style="display:none"><p id="proofError" class="error"></p>',async()=>{
if(!selectedFile)throw Error('Selecione ou cole um print.');const ext=selectedFile.type==='image/png'?'png':selectedFile.type==='image/webp'?'webp':'jpg',path=user.id+'/'+c.id+'/'+id()+'.'+ext;
const up=await sb.storage.from('checkin-proofs').upload(path,selectedFile,{contentType:selectedFile.type,upsert:false});if(up.error)throw up.error;
const res=await sb.from('submissions').insert({checkin_id:c.id,user_id:user.id,print_path:path});if(res.error){await sb.storage.from('checkin-proofs').remove([path]);throw res.error}
});const drop=document.querySelector('#proofDrop');drop.addEventListener('click',()=>document.querySelector('#proofFile').click());drop.addEventListener('keydown',e=>{if(e.key==='Enter')document.querySelector('#proofFile').click()});return}
if(action==='proof'){const {data,error:e2}=await sb.storage.from('checkin-proofs').createSignedUrl(val,90);if(e2)throw e2;window.open(data.signedUrl,'_blank','noopener,noreferrer');return}
if(action==='close'){const c=events.find(x=>x.id===val);if(!canClose(c))throw Error('Você não pode encerrar este check-in.');if(!confirm('Encerrar o check-in de '+c.boss_name+'? Novos envios serão bloqueados.'))return;const q=await sb.from('checkins').update({closed:true}).eq('id',val).eq('closed',false).select('id').single();if(q.error)throw q.error;await load();return}
if(action==='approveAll'&&isAdmin()){const e=events.find(x=>x.id===val);if(!e)return;const ids=submissions.filter(x=>x.checkin_id===val&&x.status==='pending').map(x=>x.id);if(!ids.length)return;if(!confirm('Aprovar todas as '+ids.length+' presenças pendentes exibidas de '+e.boss_name+'?'))return;for(let i=0;i<ids.length;i+=50){const q=await sb.from('submissions').update({status:'approved',reviewed_at:new Date().toISOString(),reviewed_by:user.id}).eq('checkin_id',val).eq('status','pending').in('id',ids.slice(i,i+50));if(q.error){await load();throw q.error}}await load();return}
if(['approve','reject'].includes(action)&&isAdmin()){const q=await sb.from('submissions').update({status:action==='approve'?'approved':'rejected',reviewed_at:new Date().toISOString(),reviewed_by:user.id}).eq('id',val);if(q.error)throw q.error;await load();return}
if(['rejectMember','removeMember'].includes(action)&&isAdmin()){const m=members.find(x=>x.id===val);if(!m||m.id===user.id)return;const remove=action==='removeMember';if(!confirm((remove?'Excluir acesso de ':'Recusar cadastro de ')+m.display_name+'? O histórico será preservado.'))return;const q=await sb.from('profiles').update({access_state:remove?'removed':'rejected'}).eq('id',val).select('id').single();if(q.error)throw q.error;await load();return}
if(action==='allow'&&isAdmin()){const q=await sb.from('profiles').update({approved:true,access_state:'active'}).eq('id',val);if(q.error)throw q.error;await load();return}
if(action==='role'&&isAdmin()){const m=members.find(x=>x.id===val);if(!m)return;if(!confirm('Alterar cargo de '+m.display_name+'?'))return;const q=await sb.from('profiles').update({role:m.role==='admin'?'member':'admin'}).eq('id',val);if(q.error)throw q.error;await load();return}
}catch(err){error(err)}
});
init().catch(error);
})();