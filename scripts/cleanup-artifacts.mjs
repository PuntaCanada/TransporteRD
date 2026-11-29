// Conservative, repository-local cleanup. Default is dry run.
const repo=process.env.GITHUB_REPOSITORY, token=process.env.GITHUB_TOKEN;
if(!repo||!token)throw Error("Missing repository or token");
const apply=process.env.APPLY_CLEANUP==="true";
const base="https://api.github.com/repos/"+repo;
async function api(path,method="GET"){const res=await fetch(base+path,{method,headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28"}});if(!res.ok)throw Error(method+" "+path+" "+res.status);return res.status===204?null:res.json()}
const all=[];for(let page=1;;page++){const data=await api("/actions/artifacts?per_page=100&page="+page);all.push(...data.artifacts);if(data.artifacts.length<100)break}
const screenshots=new Set(["visual-review"]);
const temporary=new Set([]);
const inventory={};for(const a of all){const g=inventory[a.name]??={count:0,bytes:0,oldest:a.created_at,newest:a.created_at};g.count++;g.bytes+=a.size_in_bytes||0;if(a.created_at<g.oldest)g.oldest=a.created_at;if(a.created_at>g.newest)g.newest=a.created_at}console.log("ARTIFACT_INVENTORY "+JSON.stringify(inventory));
const seen=new Map();const protectedPR=new Set();const runCache=new Map();const prCache=new Map();const reasons={};const skip=k=>{reasons[k]=(reasons[k]||0)+1};const now=Date.now();
let count=0,bytes=0;const candidates=[];
for(const a of all.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id-a.id)){
 const screenshot=screenshots.has(a.name),temp=temporary.has(a.name);
 if(!screenshot&&!temp)continue;
 const n=(seen.get(a.name)||0)+1;seen.set(a.name,n);
 if(a.expired||!a.workflow_run?.id){skip("expired_or_unknown");continue}
 let run=runCache.get(a.workflow_run.id);if(!run){run=await api("/actions/runs/"+a.workflow_run.id);runCache.set(a.workflow_run.id,run)}
 if(run.status!=="completed"||run.conclusion!=="success"){skip("active_or_unsuccessful");continue}
 let keepPR=false;
 if(run.event==="pull_request"){
  let prs=run.pull_requests||[];
  if(prs.length!==1 && /^[a-f0-9]{40}$/.test(run.head_sha||"")){
   const associated=await api("/commits/"+run.head_sha+"/pulls?per_page=100");
   prs=associated.filter(p=>p.head?.ref===run.head_branch&&p.head?.repo?.full_name===run.head_repository?.full_name);
  }
  if(prs.length!==1){skip("ambiguous_pr");continue}
  const num=prs[0].number;let pr=prCache.get(num);if(!pr){pr=await api("/pulls/"+num);prCache.set(num,pr)}
  const key=a.name+":"+num;keepPR=!protectedPR.has(key);protectedPR.add(key);
  if(!pr.merged_at||pr.state!=="closed"||!Number.isFinite(Date.parse(pr.merged_at))||now-Date.parse(pr.merged_at)<86400000){skip("unmerged_or_recent_pr");continue}
  if(keepPR||run.head_sha===pr.head.sha){skip("final_pr_evidence");continue}
 }else if(run.event!=="push"||run.head_branch!=="main"){skip("other_event");continue}
 if(n<=2){skip("recent_category");continue}
 const age=now-Date.parse(a.created_at);if(!Number.isFinite(age)||age<(screenshot?(n>5?1:3):1)*86400000){skip("age");continue}
 candidates.push(a);
}
console.log("PROTECTION_REASONS "+JSON.stringify(reasons));
console.log(JSON.stringify({repo,apply,total:all.length,candidates:candidates.map(a=>({id:a.id,name:a.name,created:a.created_at,bytes:a.size_in_bytes}))},null,2));
for(const a of candidates){if(apply)await api("/actions/artifacts/"+a.id,"DELETE");count++;bytes+=a.size_in_bytes||0}
console.log(JSON.stringify({apply,count,bytes}));
