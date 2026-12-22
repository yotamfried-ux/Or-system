import Link from "next/link";
import {notFound} from "next/navigation";
import {requireCoach} from "@/lib/session";
import {readReview,positiveInteger} from "@/server/landing-review";
import {defaultSections,PlanTerms} from "@/app/(public)/site";
import {LandingView} from "@/app/(public)/landing-view";

export const metadata={title:"תצוגה מקדימה פרטית",robots:{index:false,follow:false}};

export default async function Preview({searchParams}:{searchParams:Promise<{version?:string;digest?:string}>}) {
  if(!(await requireCoach()).caps.owner) notFound();
  const query=await searchParams;
  const version=query.version===undefined?null:positiveInteger(query.version)??notFound();
  const review=await readReview(version).catch(error=>{
    if(error.code==="22023") notFound();
    throw error;
  });
  const back="/coach/settings/website"+(version?"?version="+version:"");
  const current=query.digest===review.digest;
  const {content,plans}=review;
  const sections=content.sections??defaultSections;
  return <main id="main" tabIndex={-1}>
    <div className="panel stack" style={{overflowWrap:"anywhere"}}>
      <h1>תצוגה מקדימה של דף הנחיתה</h1>
      <p>{current?"תצוגה מקדימה פרטית בגודל המסך הנוכחי. הקישורים והטפסים מושבתים.":"התוכן השתנה. יש לפתוח תצוגה חדשה מהסקירה."}</p>
      {current&&<details>
        <summary>קריאת התוכן שנערך ותיאורי התמונות</summary>
        <div className="stack" style={{whiteSpace:"pre-line"}}>
          <h2>{content.hero?.title||"חסרה כותרת ראשית"}</h2>
          {[content.hero?.eyebrow,content.hero?.subtitle,content.hero?.cta_label].map((item,i)=>item&&<p key={i}>{item}</p>)}
          {sections.includes("about")&&<>
            <h2>{content.about?.title||"נעים להכיר, אני אור."}</h2>
            <p>{content.about?.body}</p><p>{content.about?.approach}</p>
          </>}
          {sections.includes("services")&&content.services?.filter(s=>s.visible!==false).map((s,i)=>
            <section key={i}><h2>{s.title}</h2><p>{s.body}</p></section>)}
          {sections.includes("plans")&&plans.length>0&&<>
            <h2>מסלולים</h2>
            {plans.map(plan=><PlanTerms key={plan.code} plan={plan}/>)}
          </>}
          {!!content.photos?.length&&<>
            <h2>תיאורי התמונות</h2>
            <ol>{content.photos.map((photo,i)=><li key={i}>{photo.alt}</li>)}</ol>
          </>}
        </div>
      </details>}
      <Link className="btn btn--quiet" href={back}>חזרה לסקירה</Link>
    </div>
    {current&&<div inert><LandingView p={review} preview={String(version??"draft")}/></div>}
  </main>;
}
