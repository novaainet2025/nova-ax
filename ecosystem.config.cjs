module.exports = {
  apps: [{
    name: "nova-ax",
    script: "dist/index.js",
    interpreter: "node",
    cwd: "/Users/nova-ai/project/nova-ax",
    env: { NODE_ENV: "production", PORT: 6300 },
    instances: 1,
    autorestart: true,
    max_restarts: 10,
    min_uptime: "30s",
    restart_delay: 5000,
    watch: false,
    max_memory_restart: "512M",
    error_file: "./logs/error.log",
    out_file: "./logs/out.log",
    log_date_format: "YYYY-MM-DD HH:mm:ss",
  }]
};
