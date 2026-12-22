import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "pg";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
import { isolatedDatabase } from "../../scripts/verify/guard.mjs";

test("PG15 migration transaction, interruption, lock contention, receipt failure, replay and drift", async () => {
  const root = new URL(isolatedDatabase());
  const admin = new Client({ connectionString:root.href });
  const name = "or_verify_upgrade_" + randomUUID().replaceAll("-","");
  const target = new URL("/" + name, root);
  const db = new Client({ connectionString:target.href });
  const cwd = mkdtempSync(join(tmpdir(),"momentus-migration-"));
  const folder = join(cwd,"supabase/migrations");
  mkdirSync(folder,{ recursive:true });
  const plan = resolve("scripts/db/migration-plan.sh");
  const initial="20261201000000_initial.sql", pending="20261202000000_upgrade.sql";
  writeFileSync(join(folder,initial),"create table public.archive(id int primary key);\n");
  const upgrade="alter table public.archive add column accepted boolean default true;\n";
  writeFileSync(join(folder,pending),upgrade);
  function render() {
    const res=spawnSync("bash",[plan],{cwd,encoding:"utf8"});
    assert.equal(res.status,0,res.stderr);
    return res.stdout;
  }
  // psql can exit a moment before its server session ends and releases the migration lock.
  async function sessionsClosed() {
    for(let i=0;i<100;i++) {
      const {rows}=await db.query(`select count(*)::int v from pg_stat_activity
        where datname=current_database() and backend_type='client backend' and pid<>pg_backend_pid()`);
      if(rows[0].v===0) return;
      await new Promise(r=>setTimeout(r,100));
    }
    assert.fail("A previous migration session is still open");
  }
  async function execute(expected) {
    await sessionsClosed();
    const result=spawnSync("psql",["-X","-q",target.href],{cwd,encoding:"utf8",input:render(),timeout:30000});
    if (expected) {
      assert.ok(result.status>0);
      assert.match(result.stderr,expected);
    } else assert.equal(result.status,0,result.stderr);
  }
  await admin.connect();
  try {
    await admin.query("create database "+name);
    try {
      await db.connect();
      const value=async sql=>(await db.query(sql)).rows[0].v;
      const absent=async()=>{
        assert.equal(await value("select count(*)::int v from pg_attribute where attrelid='archive'::regclass and attname='accepted'"),0);
        assert.equal(await value("select count(*)::int v from or_private.schema_migrations"),1);
      };
      assert.equal(await value("select current_setting('server_version_num')::int/10000 as v"),15);
      await db.query(`create schema or_private;
        create table or_private.schema_migrations(filename text primary key, applied_at timestamptz default now());
        create table public.archive(id int primary key);
        insert into public.archive select generate_series(1,10000)`);
      await execute(/Empty ledger/);
      await db.query("grant select on or_private.schema_migrations to authenticated");
      await db.query("insert into or_private.schema_migrations(filename) values($1)",[initial]);
      await db.query("select pg_advisory_lock(187654,90317)");
      await execute(/Another migration session/);
      await db.query("select pg_advisory_unlock(187654,90317)");
      await db.query("begin; lock table public.archive in access share mode");
      await execute(/lock timeout/);
      await db.query("rollback");
      await absent();
      assert.equal(await value("select relrowsecurity v from pg_class where oid='or_private.schema_migrations'::regclass"),true);
      assert.equal(await value("select has_table_privilege('authenticated','or_private.schema_migrations','select') v"),false);

      // Disconnect this fixture's migrator after ALTER and before its receipt.
      writeFileSync(join(folder,pending),upgrade+"select pg_sleep(45);\n");
      await sessionsClosed();
      const child=spawn("psql",["-X","-q",target.href],{cwd,env:{...process.env,PGAPPNAME:name},stdio:["pipe","ignore","pipe"]});
      const exited=once(child,"exit");
      let complaint="";
      child.stderr.setEncoding("utf8").on("data",text=>{complaint+=text;});
      child.stdin.end(render());
      let stopped=false;
      for(let i=0;i<100 && !stopped && child.exitCode===null;i++){
        const found=await db.query(`select pg_terminate_backend(pid) as stopped from pg_stat_activity
          where datname=current_database() and application_name=$1 and wait_event='PgSleep' and pid<>pg_backend_pid()`,[name]);
        stopped=found.rows[0]?.stopped;
        if (!stopped) await new Promise(r=>setTimeout(r,100));
      }
      assert.equal(stopped,true,"The migration was not interrupted: "+complaint);
      assert.notEqual((await exited)[0],0);
      await absent();
      writeFileSync(join(folder,pending),upgrade);
      await db.query("alter table or_private.schema_migrations add constraint receipt_fault check (source_sha256 is null)");
      await execute(/receipt_fault/);
      await absent();
      await db.query("alter table or_private.schema_migrations drop constraint receipt_fault");
      await execute();
      await execute();
      assert.equal(await value("select count(*)::int v from or_private.schema_migrations where length(source_sha256)=64"),1);
      assert.equal(await value("select sum(id)::int v from public.archive where accepted"),50005000);
      writeFileSync(join(folder,pending),upgrade+"-- changed\n");
      await execute(/absent or modified/);
      writeFileSync(join(folder,pending),upgrade);
      writeFileSync(join(folder,"20261201120000_missing.sql"),"select 1;\n");
      await execute(/Gap in migration history/);
    } finally {
      await db.end();
      await admin.query("drop database "+name);
    }
  } finally {
    await admin.end();
    rmSync(cwd,{recursive:true});
  }
});
