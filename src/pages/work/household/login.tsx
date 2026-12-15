import Head from "next/head";
import Link from "next/link";
import Script from "next/script";
import {useEffect,useRef,useState} from "react";
import styles from "@/components/household/Household.module.css";

const clientId="581809231102-2hjefn6n4b01r6ujfsnoqd21845e8mm5.apps.googleusercontent.com";
type GoogleIdentity = {initialize(options:{client_id:string;callback:(response:{credential?:string})=>void}):void;
  renderButton(parent:HTMLElement,options:{theme:string;size:string;text:string;width:number}):void};

export default function HouseholdLogin(){
  const container=useRef<HTMLDivElement>(null);
  const locked=useRef(false);
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    const box=container.current;
    const google=(window as unknown as {google?:{accounts?:{id?:GoogleIdentity}}}).google?.accounts?.id;
    if(!ready||!box||!google)return;
    let mounted=true;
    google.initialize({client_id:clientId,callback:async({credential})=>{
      if(!mounted||locked.current||!credential)return;
      locked.current=true;setBusy(true);setError("");
      try{
        const result=await fetch("/api/household-web/login",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({idToken:credential}),cache:"no-store"});
        if(!result.ok){setError("로그인하지 못했습니다. 가계부 앱과 같은 Google 계정인지 확인해 주세요.");return;}
        window.location.replace("/work/household");
      }catch{if(mounted)setError("가계부 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");}
      finally{locked.current=false;if(mounted)setBusy(false);}
    }});
    box.replaceChildren();
    google.renderButton(box,{theme:"filled_black",size:"large",text:"continue_with",width:Math.min(320,Math.max(200,box.clientWidth))});
    return()=>{mounted=false;box.replaceChildren();};
  },[ready]);
  return <>
    <Head><title>가계부 로그인</title><meta name="robots" content="noindex,nofollow"/></Head>
    <Script id="household-google-identity" src="https://accounts.google.com/gsi/client" strategy="afterInteractive"
      onReady={()=>setReady(true)} onError={()=>setError("Google 로그인 버튼을 불러오지 못했습니다.")}/>
    <div className={styles.page}>
      <main className={styles.shell}>
        <section className={styles.ledgerLogin} aria-busy={busy}>
          <h1>가계부 로그인</h1>
          <p>가계부 앱과 같은 Google 계정으로 로그인하세요.</p>
          <div ref={container}/>
          {busy&&<p role="status">로그인 중…</p>}
          {error&&<p role="alert">{error}</p>}
          <Link href="/">홈으로</Link>
        </section>
      </main>
    </div>
  </>;
}
