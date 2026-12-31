#!/usr/bin/env node
/* Run: node tools/search/ledger-search.test.cjs */
'use strict';
const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert');
const root=path.resolve(__dirname,'../..');
const c={console,Intl,Date,Math};c.window=c;vm.createContext(c);
for(const f of ['data/drops.js','assets/trd/ledger-search.js']) vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),c,{filename:f});
const L=c.TRDLedger;
let count=0;
function check(name,fn){fn();count++;}
const now=new Date(2026,11,31,12);
const run=q=>L.search(q,{now});
const ids=r=>Array.from(r.rows,x=>x.n);
const plain=[
 'posts 135 through 138','drops 135 thru 138','135 through 138','q 135 to 138','#135 through #138',
 'posts 135 to 138','drops 135 to 138','post 135 thru 138','drop 135 through 138',
 'Q drops 135 through 138','q135 to 138','POSTS 135 THROUGH 138','135 thru 138',
 '135 to 138','135 through #138','posts #135 through #138','posts from 135 through 138',
 'from 135 to 138','138 through 135','posts 138 thru 135','  drops   135   through   138  ',
 'posts 135-138','#135 through 138','q 135 – 138','posts 135 until 138'
];
for(const q of ['#135-138',...plain]) check(q,()=>{
 const r=run(q);assert.equal(r.kind,'numbers',q);assert.deepEqual(ids(r),[135,136,137,138],q);assert.equal(r.q,q.trim(),q);
});
check('refined range',()=>{
 const r=run('posts 135 through 138 ; #136');assert.deepEqual(ids(r),ids(run('#135-138 ; #136')));
});
const existing=[
 ['#10 to 20','numbers'],['1-49','numbers'],['100-200','numbers'],['#135, #137, #140-142','numbers'],
 ['10-20','delta'],['7-11','delta'],['10/22/2020','date'],['2018-10-01','date'],['Oct 22, 2018','date'],
 ['Oct 2018','month'],['1/2018','month'],['2018','year'],['2017 through 2019','range'],
 ['2017 to 2019','range'],['2017 thru 2018','range'],['2018-10-01 through 2018-10-05','range'],
 ['10/1/2018 through 10/5/2018','range'],['Oct 1, 2018 to Oct 5, 2018','range'],
 ['today','delta'],['today ±3','delta'],['135','number'],['#135','number'],['drops 135','number'],
 ['q 135','number'],['#2018','number'],['future proves past','text'],['"future proves past"','text'],
 ['"posts 135 through 138"','text'],['posts','text'],['through','text'],['image:map','image'],
 ['storm 2018','text'],['','all']
];
for(const [q,kind] of existing) check(q,()=>{assert.equal(run(q).kind,kind,q);});
for(const [q,n] of [['135',135],['#135',135],['drops 135',135],['#2018',2018]]) check(q+' single',()=>assert.deepEqual(ids(run(q)),[n]));
for(const q of ['2017 through 2019','10-20','10/22/2020','future proves past','"posts 135 through 138"']) check(q+' not rewritten',()=>assert.equal(L.plainRange(q),null));
check('word ranges',()=>{assert.deepEqual(ids(run('posts 10 through 20')),[10,11,12,13,14,15,16,17,18,19,20]);});
check('comma numbers',()=>assert.deepEqual(ids(run('posts 1,952 through 1,955')),ids(run('#1952-1955'))));
check('literal text option',()=>assert.equal(L.search('posts 135 through 138',{asText:true}).kind,'text'));
check('photo view ranges',()=>{
 // Load the photo module only through filterPhotos; the DOM is not needed for this check.
 const src=fs.readFileSync(path.join(root,'assets/trd/ledger-photos.js'),'utf8');
 const part=src.slice(src.indexOf('  function filterPhotos('),src.indexOf('  /* ---- render ---- */'));
 const p={LX:L,ITEMS:[134,135,136,137,138,139].map(n=>({n,i:0,t:n,types:['photo'],hay:'photo'})),TYPES:[],nf:String,hlTerms:()=>[]};
 vm.createContext(p);vm.runInContext(part,p);
 for(const q of ['#135-138',...plain]){
   assert.deepEqual(Array.from(p.filterPhotos(q,'','number').rows,x=>x.n),[135,136,137,138],'photos: '+q);
 }
});
console.log('Q Drop Ledger search: '+count+' checks passed.');
