import {randomUUID} from "node:crypto";
import Link from "next/link";
import {revalidatePath} from "next/cache";
import {notFound,redirect} from "next/navigation";
import {requireCoach} from "@/lib/session";
import {asUser} from "@/server/trainee";
import {readReview,positiveInteger} from "@/server/landing-review";
import {defaultSections,PlanTerms} from "@/app/(public)/site";
import {sitePhoto} from "@/server/gcs";

export const metadata={title:"סקירת דף הנחיתה",robots:{index:false,follow:false}};
const path="/coach/settings/website";
const notices={
  publish:"הטיוטה פורסמה.",restore:"התוכן שוחזר ופורסם כגרסה חדשה.",unpublish:"הפרסום בוטל.",
  stale:"הטיוטה, הפרסום או המסלולים השתנו. יש לבדוק שוב לפני אישור.",
  invalid:"יש לבדוק את תוכן הגרסה ואת האישור לפני פרסום.",
  photo:"טעינת תמונה נכשלה. הגרסה לא פורסמה. בדקי את מזהי הנכסים ונסי שוב.",
  unknown:"לא התקבל אישור. בדקי את הגרסה המפורסמת ואת ההיסטוריה לפני ניסיון נוסף."
};
const time=new Intl.DateTimeFormat("he-IL",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Jerusalem"});

export default async function Website({searchParams}:{searchParams:Promise<{version?:string;page?:string;result?:string}>}) {
  if(!(await requireCoach()).caps.owner) notFound();
  const query=await searchParams;
  const version=query.version===undefined?null:positiveInteger(query.version)??notFound();
  const page=query.page===undefined?1:positiveInteger(query.page)??notFound();
  if(page>214748365) notFound();
  const review=await readReview(version,(page-1)*10).catch(error=>{
    if(error.code==="22023") notFound();
    throw error;
  });
  const {draft,state,live,digest,content,plans,items}=review;
  const request=randomUUID();
  const sections=content.sections??defaultSections;
  const photos=content.photos?.filter(a=>a.slot==="hero"||sections.includes(a.slot))??[];
  const message=typeof query.result==="string"&&Object.hasOwn(notices,query.result)?query.result as keyof typeof notices:null;
  const source=version?"גרסה "+version:"טיוטה "+draft;
  async function apply(action:"publish"|"restore"|"unpublish",form:FormData) {
    "use server";
    if(!(await requireCoach()).caps.owner) notFound();
    if(form.get("confirmed")!=="yes" || (version!==null)!==(action==="restore")) redirect(path+"?result=invalid");
    if(action!=="unpublish") {
      // Validate the reviewed object list, never client-supplied storage keys.
      for(const photo of photos) {
        if(!await sitePhoto(photo.object).catch(()=>null)) redirect(path+"?result=photo");
      }
    }
    try {
      await asUser(db=>db.query("select or_private.landing_transition($1,$2,$3,$4,$5,$6)",
        [action,request,version,draft,state,digest]));
    } catch(error) {
      const code=(error as {code?:string}).code;
      redirect(path+"?result="+(code==="40001"?"stale":code==="22023"?"invalid":"unknown"));
    }
    for(const route of ["/","/online",path]) revalidatePath(route);
    revalidatePath("/coach/settings", "layout");
    redirect(path+"?result="+action);
  }
  return <div className="stack" style={{maxWidth:900,width:"100%",marginInline:"auto",overflowWrap:"anywhere",gap:20}}>
    <Link href="/coach/settings/business#lp-t">חזרה לעריכת דף הנחיתה</Link>
    <header className="page-head"><div><h1>סקירת דף הנחיתה</h1>
      <p>{live?"באתר מוצגת גרסה "+live:"הדף לא מפורסם"} · טיוטה שמורה {draft}</p>
    </div></header>
    {message&&<p role={["publish","restore","unpublish"].includes(message)?"status":"alert"}>{notices[message]}</p>}
    <section className="panel stack" aria-labelledby="review-heading">
      <h2 id="review-heading">{source}</h2>
      <h3>{content.hero?.title||"חסרה כותרת ראשית"}</h3>
      <p>{content.hero?.subtitle}</p>
      <Link className="btn btn--quiet" href={'/coach/website-preview?digest='+digest+(version?'&version='+version:'')}>תצוגה מקדימה במכשיר הזה</Link>
      <p>כותרת לשיתוף · {content.seo?.title || "אור · אימונים וליווי אישי"}</p>
      <p>תיאור · {content.seo?.description || content.hero?.subtitle || "אימונים וליווי אישי עם אור"}</p>
      {sections.includes("plans")&&<>
        <h3>מסלולים פעילים במועד הפרסום</h3>
        {plans.map((plan,i)=><PlanTerms key={i} plan={plan}/>)}
        {plans.length!==(content.plans?.length??0)&&<p role="alert">חלק מהקודים אינם פעילים ולא יפורסמו.</p>}
      </>}
      {version&&<p>השחזור מפרסם עותק חדש עם המסלולים הפעילים היום. שינויים בטיוטה שטרם פורסמו יישמרו.</p>}
      {version!==live||version===null?<form className="stack" action={apply.bind(null,version?"restore":"publish")}>
        <label><input type="checkbox" required name="confirmed" value="yes"/> בדקתי את {source} ואני מאשרת לפרסם את התוכן, התמונות והמחירים המוצגים</label>
        <button className="btn btn--primary" disabled={!content.hero?.title}>{version?"שחזור ופרסום כגרסה חדשה":"פרסום הטיוטה"}</button>
      </form>:<p>זו הגרסה שמוצגת כעת באתר.</p>}
      {version&&<Link href={path}>לסקירת הטיוטה השמורה</Link>}
    </section>
    <section className="panel stack" aria-labelledby="versions-heading">
      <h2 id="versions-heading">היסטוריית גרסאות</h2>
      {!items.length&&<p>אין גרסאות בעמוד זה.</p>}
      {items.slice(0,10).map(item=><Link key={item.version} href={path+"?version="+item.version+"&page="+page}>
        גרסה {item.version} · {item.title} · {time.format(new Date(item.published_at))}
        {item.version===live?" · באתר":""}{item.restored_from?" · שחזור של גרסה "+item.restored_from:""}
      </Link>)}
      <nav aria-label="דפדוף בגרסאות" className="row">
        {page>1&&<Link href={path+"?page="+(page-1)}>גרסאות חדשות יותר</Link>}
        {items.length>10&&<Link href={path+"?page="+(page+1)}>גרסאות קודמות</Link>}
      </nav>
    </section>
    {live&&!version&&<form className="panel stack" action={apply.bind(null,"unpublish")}>
      <h2>הסרת הדף מהאתר</h2>
      <label><input type="checkbox" required name="confirmed" value="yes"/> אני מאשרת להסיר את גרסה {live} מהאתר ולהפסיק קבלת פניות בדף</label>
      <button className="btn btn--quiet">ביטול פרסום</button>
    </form>}
  </div>;
}
