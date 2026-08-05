// cwd 는 이 설정 파일의 위치에서 유도한다.
// 예전에는 "/Users/nova-ai/project/nova-ax" 가 그대로 박혀 있어, 다른 머신에서는
// pm2 가 존재하지 않는 경로로 들어가려다 기동에 실패했다
// (kangNote/WSL 실측: ~/nova/nova-ax 에 설치했는데 macOS 경로를 찾아감).
// __dirname 은 pm2 가 이 파일을 require 하는 위치라 어느 머신에서도 맞는다.
module.exports = {
  apps: [{
    name: "nova-ax",
    script: "dist/index.js",
    interpreter: "node",
    cwd: __dirname,
    env: { NODE_ENV: "production", PORT: 6300 },
    instances: 1,
    exec_mode: "cluster",
    // `online` must mean that Fastify has bound :6300. PM2 waits for the
    // explicit IPC ready signal emitted immediately after app.listen().
    wait_ready: true,
    listen_timeout: 60_000,
    autorestart: true,
    max_restarts: 10,
    min_uptime: "30s",
    restart_delay: 5000,
    watch: false,
    // NCO provider subprocesses must not inherit Orca terminal hooks.
    filter_env: ["ORCA_", "OPENCODE_CONFIG_DIR"],
    max_memory_restart: "512M",
    error_file: "./logs/error.log",
    out_file: "./logs/out.log",
    log_date_format: "YYYY-MM-DD HH:mm:ss",
  }]
};
