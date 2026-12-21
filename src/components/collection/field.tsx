import type {ReactNode} from "react";
import {pendingNotice,type CollectionPoint} from "@/server/collection";
import {Notice} from "./notice";

export async function Collection({point,children}:{point:CollectionPoint;children:ReactNode}) {
  return <Notice notice={await pendingNotice(point)}>{children}</Notice>;
}
