import type {NextApiRequest, NextApiResponse} from "next";

export const config = {api: {bodyParser: {sizeLimit: "20kb"}}};
const isProduction = process.env.NODE_ENV === "production";
const origin = process.env.HOUSEHOLD_WEB_ORIGIN || (isProduction ? "https://my.xodud1202.kro.kr" : "http://localhost:3013");
const backend = (process.env.HOUSEHOLD_API_BASE || (isProduction ? "https://be.xodud1202.kro.kr/api/household-app" : "http://localhost:3010/api/household-app")).replace(/\/$/, "");
const accessCookie = isProduction ? "__Host-household_access" : "household_access";
const refreshCookie = isProduction ? "__Host-household_refresh" : "household_refresh";
const token = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
const methodId = /^[1-9]\d{0,17}$/;
type Session = {accessToken: string; refreshToken: string};
const cookie = (name: string, value: string, age: number) => name + "=" + value +
  "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + age + (isProduction ? "; Secure" : "");

function cookies(res: NextApiResponse, session?: Session) {
  res.setHeader("Set-Cookie", [
    cookie(accessCookie, session?.accessToken ?? "", session ? 900 : 0),
    cookie(refreshCookie, session?.refreshToken ?? "", session ? 30 * 86400 : 0),
  ]);
}
async function call(path: string, method: string, body?: unknown, access?: string) {
  return fetch(backend + path, {
    method, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    headers: {"Accept": "application/json", ...(body === undefined ? {} : {"Content-Type": "application/json"}),
      ...(access ? {"Authorization": "Bearer " + access} : {})},
    ...(body === undefined ? {} : {body: JSON.stringify(body)}),
  });
}
async function sessionFrom(response: Response): Promise<Session | null> {
  if (!response.ok) return null;
  const value = await response.json();
  return token(value?.accessToken) && token(value?.refreshToken) ? value : null;
}
const message = (res: NextApiResponse, status: number, text: string) => res.status(status).json({message: text});

export default async function handler(req: NextApiRequest,res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const parts = req.query.route;
  if (!Array.isArray(parts)) return message(res,404,"주소를 찾을 수 없습니다.");
  const name = parts.join("/");
  const method = req.method ?? "";
  const writes = method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE";
  if (writes && (req.headers.origin !== origin || req.headers["sec-fetch-site"] === "cross-site" ||
      !/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")))
    return message(res,403,"올바른 가계부 화면에서 다시 시도해 주세요.");

  try {
    if (name === "login" && method === "POST") {
      const idToken = req.body?.idToken;
      if (typeof idToken !== "string" || idToken.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(idToken))
        return message(res,400,"Google 로그인 정보를 확인해 주세요.");
      const result = await call("/auth/google", "POST", {idToken});
      const session = await sessionFrom(result);
      if (!session) return message(res,result.status === 401 ? 401 : 503,"Google 로그인을 완료하지 못했습니다.");
      const previous = req.cookies[refreshCookie];
      if (token(previous)) await call("/auth/logout","POST",{refreshToken: previous}).catch(() => undefined);
      cookies(res,session);
      return res.status(204).end();
    }
    const refresh = req.cookies[refreshCookie];
    if (name === "logout" && method === "POST") {
      if (token(refresh)) {
        const result = await call("/auth/logout","POST",{refreshToken:refresh});
        if (!result.ok) return message(res,503,"로그아웃에 실패했습니다. 다시 시도해 주세요.");
      }
      cookies(res);
      return res.status(204).end();
    }

    let path: string;
    if (name === "month" && method === "GET") {
      const month = req.query.month;
      if (typeof month !== "string" || !/^[1-9]\d{3}(0[1-9]|1[0-2])$/.test(month) || month === "999912")
        return message(res,400,"조회 월을 확인해 주세요.");
      path = "/web?month=" + month;
    } else if (parts.length === 1 && ["methods","entries"].includes(name) && method === "POST") {
      path = "/web/" + name;
    } else if (parts.length === 3 && parts[0] === "methods" && methodId.test(parts[1]) &&
      parts[2] === "default-funding" && method === "PATCH") {
      path = "/web/" + name;
    } else if (parts.length === 2 && methodId.test(parts[1]) &&
      ((method === "PUT" && ["methods","entries"].includes(parts[0])) || (method === "DELETE" && parts[0] === "entries"))) {
      path = "/web/" + name;
    } else if (parts.length === 3 && parts[0] === "imports" && methodId.test(parts[1]) && parts[2] === "resolve" && method === "POST") {
      path = "/" + name;
    } else return message(res,404,"주소를 찾을 수 없습니다.");

    const body = method === "POST" || method === "PUT" || method === "PATCH" ? req.body : undefined;
    if (body !== undefined && (!body || typeof body !== "object" || Array.isArray(body)))
      return message(res,400,"입력 내용을 확인해 주세요.");
    let access = req.cookies[accessCookie];
    let result = token(access) ? await call(path,method,body,access) : null;
    // The Spring endpoint checks the bearer before any action; only a definite 401 can be retried.
    if (!result || result.status === 401) {
      if (!token(refresh)) return message(res,401,"다시 로그인해 주세요.");
      const renewed = await call("/auth/refresh","POST",{refreshToken:refresh});
      if (renewed.status === 401) return message(res,401,"다시 로그인해 주세요.");
      const session = await sessionFrom(renewed);
      if (!session) return message(res,503,"로그인 상태를 확인하지 못했습니다.");
      cookies(res,session);
      access = session.accessToken;
      result = await call(path,method,body,access);
    }
    if (!result.ok) {
      const status = result.status;
      return message(res,status,status===401?"다시 로그인해 주세요.":status===404?"가계부에서 항목을 찾을 수 없습니다.":
        status===400?"결제수단, 날짜, 금액 등 입력 내용을 확인해 주세요.":status===409?"이미 처리했거나 내역이 바뀌었습니다. 새로고침해 주세요.":status===422?"알림의 거래 종류와 연결 정보를 확인해 주세요.":"가계부 서버가 응답하지 않습니다.");
    }
    if (method === "GET" || method === "PATCH") return res.status(200).json(await result.json());
    return res.status(result.status).end();
  } catch {
    return message(res,503,"가계부 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  }
}
