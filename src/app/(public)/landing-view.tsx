import {defaultSections,PlanTerms,type Content,type Plan} from "./site";
import legacy from "@/content/landing-cms-2026-12-12.json";
import {LeadForm} from "./lead-form";
import {Chrome} from "./v5/chrome";
import {Header} from "./v5/header";
import {Hero,Myths,About,Motivation,Timeline,Fit,Testimonials,Closing,Footer} from "./v5/sections";
import {Tracks} from "./v5/tracks";
import {AppPeek} from "./v5/app-peek";
import {QuizSection} from "./v5/quiz";
import {FaqSection} from "./v5/faq";
import "./v5/landing-v5.css";

type Asset=NonNullable<Content["photos"]>[number];
export function AssetImage({asset,preview}:{asset:Asset;preview?:string}) {
  const src="/api/v1/landing/media/"+asset.object.slice("landing/".length)+(preview?"?preview="+preview:"");
  return <img src={src} alt={asset.alt} decoding="async"/>;
}

// Unedited December defaults use the client's V5 copy. Override individual
// fields without rewriting the saved draft or any previously signed version.
const edited=(value?:string,previous?:string)=>value===previous?undefined:value;

export function LandingView({p,preview}:{p:{content:Content;plans:Plan[];version?:number};preview?:string}) {
  const Body=preview?"div":"main";
  const c=p.content;
  const sections=c.sections??defaultSections;
  const hero={
    title:edited(c.hero?.title,legacy.hero.title),
    eyebrow:edited(c.hero?.eyebrow,legacy.hero.eyebrow),
    subtitle:edited(c.hero?.subtitle,legacy.hero.subtitle),
    cta_label:edited(c.hero?.cta_label,legacy.hero.cta_label),
  };
  const about={title:edited(c.about?.title,legacy.about.title),body:edited(c.about?.body,legacy.about.body),approach:c.about?.approach};
  const cards=(c.services??[]).filter(s=>s.visible!==false).map(s=>{
    const previous=legacy.services.find(v=>v.kind===s.kind);
    return {kind:s.kind,title:edited(s.title,previous?.title),body:edited(s.body,previous?.body)};
  });
  const tracks=sections.includes("services")&&cards.length>0;
  const plans=sections.includes("plans")?p.plans:[];
  const contact=sections.includes("contact");
  const image=(slot:string)=>{
    const asset=c.photos?.find(a=>a.slot===slot);
    return asset?<AssetImage asset={asset} preview={preview}/>:undefined;
  };
  const gallery=c.photos?.filter(a=>a.slot==="gallery")??[];
  return <div className="v5-root">
    {!preview&&<Chrome/>}
    <div className="v5-viewport">
      <div className="v5-lp">
        <Header about={sections.includes("about")} tracks={tracks}/>
        <Body id={preview?undefined:"main"} data-landing-version={preview?undefined:p.version}>
          <Hero hero={hero} image={image("hero")} tracks={tracks}/>
          <Myths/>
          {sections.map(section=>{
            if(section==="about") return <About key={section} about={about} image={image("about")}/>;
            if(section==="services"&&tracks) return <Tracks key={section} cards={cards}/>;
            if(section==="plans"&&plans.length) return <section className="v5-lp-section" key={section}>
              <h2 className="v5-lp-h2">פרטי המסלולים</h2>
              {plans.map(plan=><PlanTerms key={plan.code} plan={plan}/>)}
            </section>;
            if(section==="gallery"&&gallery.length) return <section className="v5-lp-section" key={section}>
              <h2 className="v5-lp-h2">גלריה</h2>
              {gallery.map((asset,i)=><AssetImage key={i} asset={asset} preview={preview}/>)}
            </section>;
            return null;
          })}
          <Motivation/>
          <Timeline/>
          <AppPeek/>
          <Fit/>
          <Testimonials/>
          <QuizSection/>
          <FaqSection/>
          {contact&&<Closing/>}
          {contact&&process.env.LEADS_ENABLED==="on"&&<div id="contact" className="v5-lead-slot">
            <h3>מעדיפים שאחזור אליכם?</h3>
            <LeadForm plans={plans.map(({code,title})=>({code,title}))}/>
          </div>}
        </Body>
        <Footer contact={contact?c.contact:undefined}/>
      </div>
    </div>
  </div>;
}
