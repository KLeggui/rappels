import fs from 'fs';
import webpush from 'web-push';
const lire=(f,d)=>{try{return JSON.parse(fs.readFileSync(f))}catch{return d}};
const vieux=lire('data.json',{ev:{},tab:{},logo:{}}),data={ev:{...vieux.ev},tab:{...vieux.tab},logo:{...vieux.logo},err:[]};
const get=async(u,h={})=>{const r=await fetch(u,{headers:h,signal:AbortSignal.timeout(20000)});if(!r.ok)throw r.status;return r};
const json=async(u,h)=>(await get(u,h)).json();
const an=new Date().getFullYear();
const parAn=async f=>{const r=await Promise.allSettled([f(an),f(an+1)]);if(r.every(x=>x.status=='rejected'))throw 0;return r.flatMap(x=>x.value||[])};
const foot=c=>json('https://api.football-data.org/v4/competitions/'+c,{'X-Auth-Token':process.env.FOOTBALL_KEY||''});
const CLUBS=[['psg',/Paris Saint/],['lyon',/Olympique Lyon/],['om',/de Marseille/]];
const matchs=async(code,k)=>{const st={};try{for(const x of (await foot(code+'/teams')).teams)st[x.id]=x.venue}catch{}
return (await foot(code+'/matches')).matches.map(m=>{for(const x of [m.homeTeam,m.awayTeam])for(const [c,re] of CLUBS)if(x.crest&&re.test(x.name||''))data.logo[c]=x.crest;
return{k,t:m.utcDate,c:m.homeTeam.name+' '+m.awayTeam.name,n:(m.homeTeam.shortName||'à définir')+' – '+(m.awayTeam.shortName||'à définir'),s:m.status,v:m.venue||(m.stage=='FINAL'?undefined:st[m.homeTeam.id])}})};
const nat=(k,id)=>async()=>((await json(`https://site.web.api.espn.com/apis/site/v2/sports/soccer/all/teams/${id}/schedule?fixture=true`)).events||[]).map(e=>{const c=e.competitions[0].competitors,f=h=>c.find(x=>x.homeAway==h)?.team.displayName;return{k,t:e.date,n:f('home')+' – '+f('away'),v:e.competitions[0].venue?.fullName}});
const MOIS=['january','february','march','april','may','june','july','august','september','october','november','december'];
async function boxe(){const html=await (await get('https://www.heavyweightboxing.com/schedule')).text(),f={};
for(const m of html.matchAll(/\/fights\/([a-z0-9-]+)-vs-([a-z0-9-]+)-([a-z]+)-(\d{1,2})-(\d{4})(?=["'])/g)){const mois=MOIS.indexOf(m[3])+1;if(!mois)continue;
const nom=x=>x.split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join(' ');
f[m[0]]={k:'box',h:1,n:nom(m[1])+' – '+nom(m[2]),t:`${m[5]}-${String(mois).padStart(2,'0')}-${m[4].padStart(2,'0')}T23:00:00+01:00`}}
const l=Object.values(f).filter(e=>new Date(e.t)>Date.now());if(!l.length)throw 0;return l}
const sources={box:boxe,France:nat('France',478),Maroc:nat('Maroc',2869),
f1:()=>parAn(async y=>(await json(`https://api.jolpi.ca/ergast/f1/${y}.json`)).MRData.RaceTable.Races.map(r=>({k:'f1',t:r.date+'T'+r.time,n:r.raceName,v:r.Circuit?.Location?.locality}))),
gp:()=>parAn(async y=>(await json('https://api.motogp.pulselive.com/motogp/v1/events?seasonYear='+y)).flatMap(e=>(e.broadcasts||[]).filter(b=>b.type=='SESSION'&&b.shortname=='RAC'&&b.category?.acronym=='MGP').map(b=>({k:'gp',t:b.date_start,n:e.name,v:e.circuit?.name})))),
l1:async()=>(await matchs('FL1','l1')).filter(e=>CLUBS.some(([,re])=>re.test(e.c))),
ldc:()=>matchs('CL','ldc'),
mma:()=>parAn(async y=>((await json('https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard?dates='+y)).events||[]).map(e=>({k:'mma',t:e.date,n:e.name,v:e.competitions?.[0]?.venue?.fullName})))};
const NOMS={box:'Boxe',France:'France',Maroc:'Maroc',f1:'Formule 1',gp:'MotoGP',l1:'Ligue 1',ldc:'Ligue des champions',mma:'MMA'};
for(const k in sources){try{data.ev[k]=await sources[k]()}catch(e){data.err.push(NOMS[k])}}
for(const [c,n] of [['FL1','Ligue 1'],['CL','Ligue des champions']]){try{const d=await foot(c+'/standings');data.logo[c]=d.competition.emblem;data.tab[c]=`<h2>${n}</h2><div class="c">`+d.standings[0].table.slice(0,10).map(x=>`${x.position}. ${x.team.shortName} — ${x.points} pts`).join('<br>')+'</div>'}catch{data.err.push('classement '+n)}}
fs.writeFileSync('data.json',JSON.stringify(data));
console.log('Non mis à jour :',data.err.join(', ')||'rien');

if(!process.env.PUSH)process.exit(0);
const P=JSON.parse(process.env.PUSH),on=k=>P.off?.[k]!==false;
webpush.setVapidDetails('https://kleggui.github.io/rappels/',P.pub,P.priv);
const envoyer=(title,body)=>webpush.sendNotification(P.sub,JSON.stringify({title,body}),{TTL:3600});
if(process.env.TEST=='true')await envoyer('Test réussi','Les notifications fonctionnent.');
const etat=lire('etat.json',{}),now=Date.now(),H=36e5;
const une=async(id,titre,texte)=>{if(etat[id])return;await envoyer(titre,texte);etat[id]=now};
const quand=e=>new Date(e.t).toLocaleString('fr-FR',{timeZone:'Europe/Paris',weekday:'long',...(e.h?{}:{hour:'2-digit',minute:'2-digit'})})+(e.h?' soir (heure à confirmer)':'');
for(const [k,l] of Object.entries(data.ev))for(const e of l){const d=new Date(e.t)-now;if(!on(k)||['POSTPONED','CANCELLED'].includes(e.s)||!(d>0))continue;
const txt=`${NOMS[k]} : ${e.n}, ${quand(e)}`;
if(d<=1.25*H){if(on('h1'))await une('h1'+k+e.n+e.t,'Bientôt',txt)}
else if(d<=24.25*H&&on('h24'))await une('h24'+k+e.n+e.t,'Dans moins de 24 h',txt)}
const paris=t=>new Date(t).toLocaleString('sv-SE',{timeZone:'Europe/Paris'});
const jour=paris(now).slice(0,10);
if(paris(now).slice(11,13)=='23'){
if(on('cl1')&&new Date(jour).getUTCDay()==0)await une('cl1'+jour,'Classement Ligue 1','Touche pour le voir');
if(on('cl2')&&(data.ev.ldc||[]).some(e=>paris(e.t).startsWith(jour)))await une('cl2'+jour,'Classement LDC','Touche pour le voir')}
for(const k in etat)if(now-etat[k]>72*H)delete etat[k];
fs.writeFileSync('etat.json',JSON.stringify(etat));
