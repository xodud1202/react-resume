import Head from "next/head";
import Link from "next/link";
import styles from "@/styles/PrivacyPolicy.module.css";

type Notice = "privacy" | "terms" | "contact";
const root = "/app/notice/harunews";
const email = "taeyoung1829@gmail.com";
const operator = "이태영";
const titles: Record<Notice, string> = {
  privacy: "개인정보처리방침",
  terms: "서비스 이용약관",
  contact: "앱 문의",
};

export default function HaruNewsNoticePage({ notice }: { notice: Notice }) {
  const title = `하루뉴스 ${titles[notice]}`;
  return (
    <>
      <Head>
        <title>{title}</title>
        <meta name="description" content={`하루뉴스의 ${titles[notice]} 안내입니다.`} />
      </Head>
      <main className={styles.page}>
        <article className={styles.policy} aria-labelledby="harunews-notice-title">
          <h1 id="harunews-notice-title" className={styles.title}>{title}</h1>
          <div className={styles.content}>
            {notice === "privacy" ? <Privacy /> : notice === "terms" ? <Terms /> : <Contact />}
          </div>
          <nav aria-label="하루뉴스 관련 문서" style={{ display: "flex", flexWrap: "wrap", gap: "8px 20px", marginTop: 24 }}>
            {(Object.keys(titles) as Notice[]).filter(item => item !== notice && item !== "contact").map(item =>
              <Link key={item} href={`${root}/${item}`} style={{ textDecoration: "underline" }}>{titles[item]}</Link>)}
          </nav>
        </article>
      </main>
    </>
  );
}

function EmailLink() {
  return <a href={`mailto:${email}`} style={{ textDecoration: "underline" }}>{email}</a>;
}

function Privacy() {
  return <>
    <p>이 방침은 {operator}이 운영하는 하루뉴스 Android 앱과 뉴스 요약 서비스에 적용합니다. 앱은 별도 회원가입이나 로그인을 요구하지 않습니다.</p>
    <h2>1. 뉴스 조회와 기기에 저장하는 정보</h2>
    <p>앱은 뉴스 요약을 불러오기 위해 선택한 날짜와 조회 요청을 서버로 전송합니다. 요청을 처리할 때 접속 IP 주소와 요청 시각 같은 통신 정보가 서버나 중계 인프라에서 처리될 수 있습니다. 이러한 정보는 서비스 제공, 장애 대응과 보안을 위해 필요한 범위에서 처리하며, 해당 목적이 끝나면 파기합니다. 법령상 보관 의무가 있으면 해당 기간 동안 별도로 보관합니다.</p>
    <p>읽음 여부, 광고 안내를 본 여부와 마지막 광고가 표시된 시각은 앱 기능을 제공하기 위해 기기에 저장합니다. 앱은 이 기록을 하루뉴스 뉴스 서버로 보내지 않습니다. 기기에 저장한 기록은 Android 설정에서 앱 저장공간을 지우거나 앱을 삭제하여 지울 수 있습니다. Android 백업이 적용된 경우 백업 사본은 기기의 백업 설정에서 별도로 관리할 수 있습니다.</p>
    <h2>2. Google AdMob 광고와 개인정보 선택</h2>
    <p>이 앱은 Google AdMob의 Google 모바일 광고 SDK와 동의 도구를 사용합니다. Google은 광고 제공·측정, 분석 및 부정 이용 방지를 위해 IP 주소(대략적인 위치 추정에 이용될 수 있음), 앱·광고와의 상호작용, 진단 정보, 광고 ID나 앱 세트 ID 등 기기 관련 식별자를 수집하거나 공유할 수 있습니다. 실제 처리는 지역, 이용자의 동의와 기기 설정에 따라 달라집니다.</p>
    <p>동의가 필요한 경우 앱의 동의 화면에서 선택할 수 있으며, 앱에 ‘광고 개인정보 설정’이 표시되는 경우 선택을 다시 확인하거나 변경할 수 있습니다. Android의 광고 설정에서 광고 ID 및 관련 설정을 관리할 수도 있습니다. Google의 개인정보 처리 및 보호 선택지는 <a href="https://policies.google.com/privacy?hl=ko" style={{ textDecoration: "underline" }}>Google 개인정보처리방침</a>과 <a href="https://policies.google.com/technologies/partner-sites?hl=ko" style={{ textDecoration: "underline" }}>Google이 광고 파트너 앱의 정보를 사용하는 방법</a>에 안내되어 있습니다.</p>
    <h2>3. 이메일 문의의 처리와 삭제</h2>
    <p>이용자가 이메일로 문의하면 발신 이메일 주소와 문의 내용, 이용자가 첨부한 자료를 문의 확인, 답변 및 오류 해결을 위해 처리합니다. 문의 메일은 Gmail을 통해 수신합니다. 불필요한 개인정보나 민감한 정보는 보내지 마세요.</p>
    <p>문의 처리를 마친 뒤에는 지체 없이 삭제합니다. 다만 법령상 보관해야 하는 정보는 해당 기간 동안 별도로 보관하고 기간이 끝나면 파기합니다.</p>
    <h2>4. 이용자의 권리와 문의처</h2>
    <p>이용자 또는 법정대리인은 개인정보 열람, 정정, 삭제 또는 처리정지를 요청할 수 있습니다. 개인정보 보호 담당자는 {operator}이며, 연락처는 <EmailLink />입니다.</p>
    <h2>5. 방침 변경</h2>
    <p>방침이 변경되면 이 페이지에서 변경 내용과 적용일을 안내하며, 관계 법령에서 요구하는 경우 별도로 고지합니다.</p>
  </>;
}

function Terms() {
  return <>
    <p>이 약관은 {operator}이 운영하는 하루뉴스의 이용에 적용합니다.</p>
    <h2>1. 서비스의 이용</h2>
    <p>하루뉴스는 별도 회원가입 없이 뉴스 요약을 제공하는 무료 앱입니다. 서비스에는 광고가 표시될 수 있으며, 기기나 네트워크 이용에 따른 통신비는 이용자의 요금제에 따릅니다.</p>
    <h2>2. 요약과 원문</h2>
    <p>뉴스 요약은 주요 내용을 빠르게 살펴보기 위한 자료이며, 원문의 모든 사실과 맥락을 담지는 않습니다. 중요한 판단에 앞서 원문과 공식 자료를 함께 확인해 주세요. 잘못된 내용이나 출처 표기는 문의처로 알려주시면 확인하겠습니다.</p>
    <h2>3. 권리와 책임</h2>
    <p>원문 기사, 사진 등 제3자 콘텐츠의 권리는 각 권리자에게 있습니다. 앱 이용이 해당 콘텐츠를 복제하거나 배포할 권리를 부여하는 것은 아닙니다. 운영자와 이용자의 책임 및 분쟁 해결은 관계 법령에 따르며, 이 약관은 법령에 따른 이용자의 권리를 제한하지 않습니다.</p>
    <h2>4. 개인정보와 약관 변경</h2>
    <p>개인정보 처리에 관한 내용은 <Link href={`${root}/privacy`} style={{ textDecoration: "underline" }}>하루뉴스 개인정보처리방침</Link>에서 확인할 수 있습니다. 약관이 변경되면 이 페이지에 변경 내용과 적용일을 안내합니다. 문의: <EmailLink />.</p>
  </>;
}

function Contact() {
  return <>
    <p>앱 이용, 오류 신고, 기사 요약의 정정·출처 문의 및 개인정보 관련 요청을 아래 이메일로 보내주세요.</p>
    <p>운영자: {operator}<br />이메일: <EmailLink /></p>
    <p>기사 관련 문의에는 앱에 표시된 날짜와 해당 요약을 함께 적어주시면 확인에 도움이 됩니다. 문의에 필요하지 않은 개인정보는 보내지 마세요.</p>
  </>;
}
