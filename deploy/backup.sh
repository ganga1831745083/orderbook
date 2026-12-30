#!/bin/bash
# SQL Server 自动备份：首次启动立即备份一次，之后每天 03:00 备份，清理超过保留期的旧备份
set -u
BACKUP_DIR=/backup
DB_NAME="${DB_NAME:-OrderBookDB}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"
SQLCMD=/opt/mssql-tools18/bin/sqlcmd
REMOTE_BACKUP_DIR=/var/opt/mssql/backup

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }

# 绿联 NAS 挂载目录默认属主为 root，放开写权限给 sqlserver 的 mssql 用户（UID 10001）
chmod -R a+rwX "$BACKUP_DIR" 2>/dev/null || true

do_backup() {
  chmod -R a+rwX "$BACKUP_DIR" 2>/dev/null || true
  local ts name
  ts="$(date +%Y%m%d_%H%M%S)"
  name="${DB_NAME}_${ts}.bak"
  log "开始备份 ${DB_NAME} -> ${name}"
  if "$SQLCMD" -S sqlserver -U sa -P "$DB_PASSWORD" -C \
      -Q "BACKUP DATABASE [${DB_NAME}] TO DISK = N'${REMOTE_BACKUP_DIR}/${name}' WITH INIT, STATS = 10"; then
    log "备份成功: ${name}"
  else
    log "备份失败: ${name}"
    return 1
  fi
  log "清理 ${RETENTION_DAYS} 天前的旧备份"
  find "$BACKUP_DIR" -maxdepth 1 -type f -name "${DB_NAME}_*.bak" \
    -mmin +$((RETENTION_DAYS * 1440)) -print -delete
}

log "备份服务启动，目录=${BACKUP_DIR}，保留=${RETENTION_DAYS} 天，每日 03:00 执行"
do_backup || true

while true; do
  now="$(date +%s)"
  next="$(date -d '03:00:00' +%s)"
  if [ "$next" -le "$now" ]; then
    next="$(date -d 'tomorrow 03:00:00' +%s)"
  fi
  wait_sec=$((next - now))
  log "下次备份: $(date -d "@$next" '+%Y-%m-%d %H:%M:%S')（约 $((wait_sec / 60)) 分钟后）"
  sleep "$wait_sec"
  do_backup || true
done
