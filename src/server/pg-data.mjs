// Internal, server-side only. The only callers choose the relation, projection
// and RPC in application code. No HTTP endpoint accepts a query description.
const ident = s => {
  if (typeof s!=="string" || !/^[a-z_][a-z0-9_]*$/.test(s)) throw Error("invalid identifier");
  return '"'+s+'"';
};
const failure = e => ({data:null,count:null,error:{
  code:/^[A-Z0-9]{5}$/.test(e.code) ? e.code : "XX000",
  message:/^[a-z_]{1,80}$/.test(e.message) ? e.message : "database_error"
}});

// Function signatures by database role, so a screen does not ask the catalog again for each call.
const signatures=new Map();

export function pgData(transaction) {
  async function rpc(name, args={}) {
    try {
      return await transaction(async (db,role)=>{
        const keys=Object.keys(args).filter(k=>args[k]!==undefined);
        const known=role+" "+name+"("+keys.join(",")+")";
        let signature=signatures.get(known);
        if(!signature) {
          const meta=await db.query(`select p.proretset, p.proargnames, p.proargtypes::oid[] as types
            from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace
            and p.proname=$1 and p.prokind='f' and has_function_privilege(p.oid,'EXECUTE')
            and $2::text[] <@ coalesce(p.proargnames[1:p.pronargs],array[]::text[])
            and coalesce(p.proargnames[1:p.pronargs-p.pronargdefaults],array[]::text[]) <@ $2::text[]`,[name,keys]);
          if(meta.rowCount!==1) throw Error("rpc_unavailable");
          signature=meta.rows[0];
        }
        const {proretset,proargnames,types}=signature;
        const params=keys.map(k=>{
          const v=args[k];
          return v!==null && [114,3802].includes(Number(types[proargnames.indexOf(k)])) ? JSON.stringify(v) : v;
        });
        const call='public.'+ident(name)+'('+keys.map((k,i)=>ident(k)+' => $'+(i+1)).join(',')+')';
        // JSON conversion in PostgreSQL preserves DATE and numeric values,
        // composite records, scalar and set-returning function semantics.
        // A refused or failed call looks the function up again next time.
        signatures.delete(known);
        const r=await db.query(proretset ?
          'select coalesce(json_agg(x),\'[]\') as result from '+call+' x' :
          'select to_json('+call+') as result',params);
        signatures.set(known,signature);
        return {data:r.rows[0].result,error:null};
      });
    } catch(e) { return failure(e); }
  }
  function from(table) {
    const filters=[], order=[], params=[];
    let columns,limit="",offset="",mode="many",head=false;
    const bind = v=>"$"+params.push(v);
    const where = (k,op,v)=>{filters.push(ident(k)+op+bind(v)); return query;};
    const query = {
      select(cols="*",opts={}) {
        columns=cols==="*" ? "*" : cols.split(",").map(x=>ident(x.trim())).join(",");
        head=opts.head===true;
        return query;
      },
      eq:(k,v)=>where(k,"=",v),neq:(k,v)=>where(k,"<>",v),gte:(k,v)=>where(k,">=",v),
      gt:(k,v)=>where(k,">",v),lt:(k,v)=>where(k,"<",v),lte:(k,v)=>where(k,"<=",v),
      is(k,v) { if(v!==null) throw Error("unsupported filter"); filters.push(ident(k)+" is null"); return query; },
      not(k,op,v) { if(op!=="is" || v!==null) throw Error("unsupported filter"); filters.push(ident(k)+" is not null"); return query; },
      in(k,values) { filters.push(ident(k)+"=any("+bind(values)+")"); return query; },
      order(k,opts={}) { order.push(ident(k)+(opts.ascending===false?" desc":" asc")); return query; },
      limit(n) { if (!Number.isSafeInteger(n) || n<0) throw Error("bad limit"); limit=" limit "+n; return query; },
      offset(n) { if (!Number.isSafeInteger(n) || n<0) throw Error("bad offset"); offset=" offset "+n; return query; },
      maybeSingle(){ mode="maybe"; return query; },
      single(){ mode="one"; return query; },
      // oxlint-disable-next-line unicorn/no-thenable -- Intentional PromiseLike adapter for awaited parameterized queries.
      then(resolve,reject) {
        return transaction(async db=>{
          const sql="select "+columns+" from public."+ident(table)+(filters.length?" where "+filters.join(" and "):"")+
            (order.length?" order by "+order.join(","):"")+limit+offset;
          const r=await db.query("select "+(head?"count(*)::integer":"coalesce(json_agg(x),'[]')")+" as result from ("+sql+") x",params);
          const rows=r.rows[0].result;
          if(head) return {data:null,error:null,count:rows};
          if(mode!=="many" && (rows.length>1 || (!rows.length && mode==="one"))) throw Error("unexpected_cardinality");
          return {data:mode==="many"?rows:rows[0]??null,error:null};
        },{readOnly:true}).catch(failure).then(resolve,reject);
      }
    };
    return query;
  }
  return {from,rpc};
}
