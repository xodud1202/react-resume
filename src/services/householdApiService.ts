type Options={method?:"GET"|"POST"|"PUT"|"PATCH"|"DELETE";body?:object;signal?:AbortSignal;cache?:RequestCache};

export async function requestHousehold<T=unknown>(path:string,options:Options={}){
  const method=options.method??"GET";
  const response=await fetch("/api/household-web"+path,{
    method, signal:options.signal, cache:"no-store",
    ...(method!=="GET"?{headers:{"Content-Type":"application/json"},body:JSON.stringify(options.body??{})}:{}),
  });
  const data=response.status===204||response.status===201?null:await response.json().catch(()=>null);
  return {ok:response.ok,status:response.status,data:response.ok?data as T|null:null,message:!response.ok&&typeof data?.message==="string"?data.message:""};
}
