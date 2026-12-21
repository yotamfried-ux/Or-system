import type {Database} from "@/types/database";

type Tables=Database["public"]["Tables"];
type Procedures=Database["public"]["Functions"];
type Trim<S extends string>=S extends ` ${infer R}`?Trim<R>:S extends `${infer R} `?Trim<R>:S;
type Names<S extends string>=S extends `${infer L},${infer R}`?Trim<L>|Names<R>:Trim<S>;
type Projection<Row,S extends string>=S extends "*"?Row:Pick<Row,Extract<Names<S>,keyof Row>>;
export type Result<T>={data:T|null;count?:number|null;error:{code:string;message:string}|null};
type Query<T> = PromiseLike<Result<T[]>> & {
  [op in "eq"|"neq"|"lt"|"lte"|"gt"|"gte"|"is"|"in"]:(column:string,value:unknown)=>Query<T>;
} & {
  not(column:string,operator:"is",value:null):Query<T>;
  limit(n:number):Query<T>;
  offset(n:number):Query<T>;
  order(column:string,options?:{ascending?:boolean}):Query<T>;
  maybeSingle():PromiseLike<Result<T>>;
  single():PromiseLike<Result<T>>;
};
export interface DataAccess {
  from<K extends keyof Tables>(name:K):{
    select<S extends string="*">(columns?:S,options?:{head?:boolean;count?:"exact"}):Query<Projection<Tables[K]["Row"],S>>;
  };
  rpc<K extends keyof Procedures>(name:K,args?:Procedures[K]["Args"]):Promise<Result<Procedures[K]["Returns"]>>;
}
