// Offline by default. Build JSON using the encoder so Monitoring's quoted
// resource and metric filters remain valid strings in the request body.
import {pathToFileURL} from "node:url";

export function policies({service,channel,uptime,database,maxConnections}) {
  if (!/^[a-z][a-z0-9-]{0,62}$/.test(service) ||
      !/^projects\/[a-zA-Z0-9-]+\/notificationChannels\/\d+$/.test(channel) ||
      !/^[a-zA-Z0-9_-]+$/.test(uptime) || !/^[a-zA-Z0-9-]+:[a-zA-Z0-9-]+$/.test(database) ||
      !Number.isInteger(maxConnections) || maxConnections<1)
    throw Error("Expected service, existing channel, uptime check ID, project:instance and measured connection limit");
  const run = `resource.type="cloud_run_revision" AND resource.labels.service_name="${service}"`;
  const sql = `resource.type="cloudsql_database" AND resource.labels.database_id="${database}"`;
  function threshold(name,scope,metric,aligner,value,period="300s",extra="",comparison="COMPARISON_GT") {
    const displayName = `Momentus ${service} ${name}`;
    const filter = scope+' AND metric.type="'+metric+'"'+extra;
    return {displayName,combiner:"OR",conditions:[{displayName,conditionThreshold:{
      filter,comparison,thresholdValue:value,duration:period,
      aggregations:[{alignmentPeriod:"60s",perSeriesAligner:aligner}],
    }}],notificationChannels:[channel],enabled:true};
  }
  return [
    threshold("5xx per second",run,"run.googleapis.com/request_count","ALIGN_RATE",0.05,"120s",' AND metric.labels.response_code_class="5xx"'),
    threshold("p95 request ms",run,"run.googleapis.com/request_latencies","ALIGN_PERCENTILE_95",2500),
    threshold("p95 memory",run,"run.googleapis.com/container/memory/utilizations","ALIGN_PERCENTILE_95",0.85),
    threshold("p95 CPU",run,"run.googleapis.com/container/cpu/utilizations","ALIGN_PERCENTILE_95",0.85),
    threshold("SQL storage",sql,"cloudsql.googleapis.com/database/disk/utilization","ALIGN_MAX",0.8),
    threshold("SQL CPU",sql,"cloudsql.googleapis.com/database/cpu/utilization","ALIGN_MEAN",0.85),
    threshold("SQL connections",sql,"cloudsql.googleapis.com/database/postgresql/num_backends","ALIGN_MAX",Math.floor(maxConnections*0.8)),
    threshold("uptime",`resource.type="uptime_url" AND metric.labels.check_id="${uptime}"`,
      "monitoring.googleapis.com/uptime_check/check_passed","ALIGN_FRACTION_TRUE",1,"120s","","COMPARISON_LT"),
  ];
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {CLOUD_RUN_SERVICE:service="or-system",CHANNEL_ID:channel,UPTIME_CHECK_ID:uptime,SQL_DATABASE_ID:database,SQL_MAX_CONNECTIONS}=process.env;
  for (const policy of policies({service,channel,uptime,database,maxConnections:Number(SQL_MAX_CONNECTIONS)}))
    console.log(JSON.stringify(policy));
}
