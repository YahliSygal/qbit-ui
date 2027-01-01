// qBittorrent's settings: what they're called, what they accept, and how they have to be sent. Checked against the 5.1.0 source. No DOM in here.

// --- typing

export function parse(type, text) {
  const s = text.trim();
  if (type === 'decimal') return /^-?\d+(\.\d+)?$/.test(s) ? { value: Number(s) } : { error: 'Type a number' };
  if (type === 'number') return /^-?\d+$/.test(s) ? { value: Number(s) } : { error: 'Type a whole number' };
  if (type === 'rate') return /^\d+$/.test(s) ? { value: Number(s) * 1024 } : { error: 'Type a whole number' }; // typed in KiB/s, sent in bytes
  if (type === 'port') return /^\d+$/.test(s) && Number(s) >= 1 && Number(s) <= 65535 ? { value: Number(s) } : { error: 'Type a port, 1 to 65535' };
  return { value: text };
}

// --- saving

// qBittorrent ignores or misreads these when they come without the other one.
const PAIRS = [
  ['schedule_from_hour', 'schedule_from_min'], ['schedule_to_hour', 'schedule_to_min'],
  ['max_ratio', 'max_ratio_enabled'], ['max_seeding_time', 'max_seeding_time_enabled'], ['max_inactive_seeding_time', 'max_inactive_seeding_time_enabled'],
];

export function payload(changes, now) {
  const out = { ...changes };
  for (const [a, b] of PAIRS) {
    if (a in changes && !(b in changes)) out[b] = now[b];
    if (b in changes && !(a in changes)) out[a] = now[a];
  }
  return out;
}

// After saving, the settings are read back. These are the keys that came back different.
export const notTaken = (sent, now) => Object.keys(sent).filter((k) => k in now && String(sent[k]) !== String(now[k]));

const USERS = 'Sonarr, Radarr, your scripts and the phone app use it too, so they can stop working until you change it there.';
const RISK = {
  web_ui_port: (v) => `The web port becomes ${v}. This page moves to that port. ${USERS}`,
  web_ui_address: (v) => `qBittorrent will answer only on the address ${v || '(any)'}. With a wrong one, nothing can reach it. ${USERS}`,
  web_ui_username: (v) => `The username becomes ${v}. ${USERS}`,
  web_ui_password: () => `The password changes. ${USERS}`,
  bypass_local_auth: (v) => `Programs on the server itself will ${v ? 'get in without a login' : 'need the login'}.`,
  bypass_auth_subnet_whitelist_enabled: (v) => `The allowed addresses will ${v ? 'get in without a login' : 'need the login, and that includes you'}.`,
  bypass_auth_subnet_whitelist: () => 'The list of addresses that get in without a login changes. If yours is not on it, you need the login.',
  use_https: (v) => `The page's address changes to ${v ? 'https, and without a working certificate nothing can reach it' : 'http'}. ${USERS}`,
  web_ui_https_cert_path: () => 'The https certificate changes. With a wrong one, nothing can reach qBittorrent over https.',
  web_ui_https_key_path: () => 'The https key changes. With a wrong one, nothing can reach qBittorrent over https.',
  web_ui_domain_list: () => 'The server domains change. If the name you use is not on the list, qBittorrent refuses you.',
  web_ui_host_header_validation_enabled: (v) => `The check of the server's name goes ${v ? 'on. If the name you use is not in the server domains, qBittorrent refuses you' : 'off'}.`,
  web_ui_csrf_protection_enabled: () => 'The protection against requests from other sites changes. That can block this page, or open it to other sites.',
  web_ui_secure_cookie_enabled: (v) => `The login cookie will ${v ? 'only work over https' : 'also work over http'}.`,
  web_ui_reverse_proxy_enabled: () => 'Which address qBittorrent thinks you come from can change, and with it whether you need the login.',
  web_ui_reverse_proxies_list: () => 'Which address qBittorrent thinks you come from can change, and with it whether you need the login.',
  web_ui_use_custom_http_headers_enabled: () => 'The extra headers change. A wrong one can stop this page from loading.',
  web_ui_custom_http_headers: () => 'The extra headers change. A wrong one can stop this page from loading.',
  web_ui_max_auth_fail_count: () => 'How many wrong logins block an address changes.',
  web_ui_ban_duration: () => 'How long a blocked address stays blocked changes.',
  alternative_webui_path: () => 'The folder of this page changes. With a wrong one, the page is gone.',
};
export const risks = (changes) => Object.keys(changes).filter((k) => RISK[k]).map((k) => RISK[k](changes[k]));

// A category's own download folder is lost unless it's sent along.
export function categoryForm(category, savePath) {
  const form = { category: category.name, savePath }, d = category.download_path;
  if (d === false) Object.assign(form, { downloadPathEnabled: false, downloadPath: '' });
  else if (typeof d === 'string') Object.assign(form, { downloadPathEnabled: true, downloadPath: d });
  return form;
}

// --- the order of the groups, by name

const GROUP = { hebits: 'HeBits', speedapp: 'SpeedApp', public: 'Public', other: 'Other private', unknown: 'Not known yet' };
const groupName = (id, rules) => GROUP[id] || rules[id]?.name || id.replace(/^host:/, '');
export const namesFromOrder = (ids, rules) => ids.map((id) => groupName(id, rules)).join(', ');
export function orderFromNames(text, ids, rules) {
  const out = [];
  for (const name of text.split(',').map((s) => s.trim()).filter(Boolean)) {
    const id = ids.find((x) => groupName(x, rules).toLowerCase() === name.toLowerCase());
    if (!id) return { error: `There's no group called ${name}` };
    if (!out.includes(id)) out.push(id);
  }
  return { value: [...out, ...ids.filter((id) => !out.includes(id))] };
}

// --- which setting is where

// On the other pages, or behind their own button.
export const SHOWN = new Set(['dl_limit', 'up_limit', 'alt_dl_limit', 'alt_up_limit', 'scheduler_enabled', 'scheduler_days', 'schedule_from_hour', 'schedule_from_min', 'schedule_to_hour', 'schedule_to_min',
  'save_path', 'preallocate_all', 'incomplete_files_ext', 'delete_torrent_content_files', 'queueing_enabled', 'max_active_downloads', 'max_active_uploads', 'max_active_torrents', 'dont_count_slow_torrents',
  'listen_port', 'max_connec', 'max_connec_per_torrent', 'max_uploads', 'max_uploads_per_torrent', 'dht', 'web_ui_port', 'bypass_local_auth', 'bypass_auth_subnet_whitelist_enabled', 'web_ui_username', 'alternative_webui_enabled']);

export const DAYS = ['Every day', 'Weekdays', 'Weekends', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((name, i) => [i, name]);
const MOVES = [[true, 'Move the files'], [false, 'Leave them, and turn automatic folders off']];

// [label, options]. Options are [value, text].
const ADVANCED = {
  locale: ['Language of the normal page'], performance_warning: ['Log performance warnings'], status_bar_external_ip: ['Show the external IP in the normal page'], confirm_torrent_deletion: ['Ask before deleting, in the normal page'],
  file_log_enabled: ['Write a log file'], file_log_path: ['Folder of the log file'], file_log_backup_enabled: ['Back up the log file when it gets big'], file_log_max_size: ['Big means, KiB'], file_log_delete_old: ['Delete old log backups'],
  file_log_age: ['Old means'], file_log_age_type: ['Old is counted in', [[0, 'Days'], [1, 'Months'], [2, 'Years']]],
  torrent_content_layout: ['Folder for a new torrent', [['Original', 'As in the torrent'], ['Subfolder', 'Always make one'], ['NoSubfolder', 'Never make one']]], add_to_top_of_queue: ['Add new torrents to the top of the queue'],
  add_stopped_enabled: ["Don't start new torrents"], torrent_stop_condition: ['Stop a new torrent when', [['None', 'Never'], ['MetadataReceived', 'Its details are in'], ['FilesChecked', 'Its files are checked']]],
  merge_trackers: ['Merge trackers when the torrent is there already'], auto_delete_mode: ['Delete the .torrent file after adding', [[0, 'Never'], [1, 'If it was added'], [2, 'Always']]], use_unwanted_folder: ['Keep skipped files in a .unwanted folder'],
  auto_tmm_enabled: ['Folders are chosen', [[false, 'By hand'], [true, 'Automatically, by category']]], torrent_changed_tmm_enabled: ["When a torrent's category changes", MOVES], save_path_changed_tmm_enabled: ['When the default folder changes', MOVES],
  category_changed_tmm_enabled: ["When a category's folder changes", MOVES], use_subcategories: ['Subcategories'], temp_path_enabled: ['Keep unfinished downloads in another folder'], temp_path: ['Folder for unfinished downloads'],
  use_category_paths_in_manual_mode: ["Use the category's folder when folders are chosen by hand"], export_dir: ['Copy .torrent files to'], export_dir_fin: ['Copy .torrent files of finished downloads to'], scan_dirs: ['Watched folders'],
  excluded_file_names_enabled: ['Skip files by name'], excluded_file_names: ['Names to skip, one per line'],
  mail_notification_enabled: ['Email when a download finishes'], mail_notification_sender: ['Email from'], mail_notification_email: ['Email to'], mail_notification_smtp: ['Mail server'], mail_notification_ssl_enabled: ['Mail server uses SSL'],
  mail_notification_auth_enabled: ['Mail server needs a login'], mail_notification_username: ['Mail username'], mail_notification_password: ['Mail password'],
  autorun_on_torrent_added_enabled: ['Run a program when a torrent is added'], autorun_on_torrent_added_program: ['Program to run when added'], autorun_enabled: ['Run a program when a download finishes'], autorun_program: ['Program to run when finished'],
  ssl_enabled: ['SSL torrents'], ssl_listen_port: ['Port for SSL torrents'], random_port: ['Random port (old setting)'], upnp: ['Forward the port with UPnP'],
  i2p_enabled: ['I2P'], i2p_address: ['I2P address'], i2p_port: ['I2P port'], i2p_mixed_mode: ['Mix I2P with normal peers'], i2p_inbound_quantity: ['I2P tunnels in'], i2p_outbound_quantity: ['I2P tunnels out'], i2p_inbound_length: ['I2P hops in'], i2p_outbound_length: ['I2P hops out'],
  proxy_type: ['Proxy', [['None', 'None'], ['SOCKS4', 'SOCKS4'], ['SOCKS5', 'SOCKS5'], ['HTTP', 'HTTP']]], proxy_ip: ['Proxy address'], proxy_port: ['Proxy port'], proxy_auth_enabled: ['Proxy needs a login'], proxy_username: ['Proxy username'], proxy_password: ['Proxy password'],
  proxy_hostname_lookup: ['Look names up through the proxy'], proxy_bittorrent: ['Proxy for torrents'], proxy_peer_connections: ['Proxy for peers'], proxy_rss: ['Proxy for RSS'], proxy_misc: ['Proxy for everything else'],
  ip_filter_enabled: ['IP filter'], ip_filter_path: ['IP filter file'], ip_filter_trackers: ['IP filter for trackers too'], banned_IPs: ['Banned addresses, one per line'],
  bittorrent_protocol: ['Protocol', [[0, 'TCP and µTP'], [1, 'TCP'], [2, 'µTP']]], limit_utp_rate: ['Speed limits count for µTP'], limit_tcp_overhead: ['Speed limits count overhead'], limit_lan_peers: ['Speed limits count for the home network'],
  pex: ['PeX'], lsd: ['Local peer discovery'], encryption: ['Encryption', [[0, 'Allowed'], [1, 'Required'], [2, 'Off']]], anonymous_mode: ['Anonymous mode'], max_active_checking_torrents: ['Torrents checked at once'],
  slow_torrent_dl_rate_threshold: ['Slow means: download under, KiB/s'], slow_torrent_ul_rate_threshold: ['Slow means: upload under, KiB/s'], slow_torrent_inactive_timer: ['Slow means: for this long, seconds'],
  max_ratio_enabled: ['Stop every torrent at a ratio'], max_ratio: ['That ratio'], max_seeding_time_enabled: ['Stop every torrent after seeding for a time'], max_seeding_time: ['That time, minutes'],
  max_inactive_seeding_time_enabled: ['Stop every torrent after seeding to nobody for a time'], max_inactive_seeding_time: ['That time to nobody, minutes'],
  max_ratio_act: ['At the ratio or time', [[0, 'Stop it'], [1, 'Remove it'], [3, 'Remove it and its files'], [2, 'Turn super seeding on']]],
  add_trackers_enabled: ['Add trackers to new downloads'], add_trackers: ['Trackers to add'], add_trackers_from_url_enabled: ['Add trackers from an address'], add_trackers_url: ['Address of that list'], add_trackers_url_list: ['Trackers from that address'],
  web_ui_domain_list: ['Server domains'], web_ui_address: ['Web address to listen on'], web_ui_upnp: ['Forward the web port with UPnP'], use_https: ['https'], web_ui_https_cert_path: ['https certificate'], web_ui_https_key_path: ['https key'],
  bypass_auth_subnet_whitelist: ['Addresses that skip the login, one per line'], web_ui_max_auth_fail_count: ['Wrong logins before an address is blocked'], web_ui_ban_duration: ['Blocked for, seconds'], web_ui_session_timeout: ['Login lasts, seconds'],
  alternative_webui_path: ['Folder of this page'], web_ui_clickjacking_protection_enabled: ['Clickjacking protection'], web_ui_csrf_protection_enabled: ['Protection against other sites (CSRF)'], web_ui_secure_cookie_enabled: ['Login cookie only over https'],
  web_ui_host_header_validation_enabled: ["Check the server's name"], web_ui_use_custom_http_headers_enabled: ['Extra http headers'], web_ui_custom_http_headers: ['The extra headers, one per line'], web_ui_reverse_proxy_enabled: ['Behind a reverse proxy'], web_ui_reverse_proxies_list: ['Trusted reverse proxies'],
  dyndns_enabled: ['Dynamic domain name'], dyndns_service: ['Dynamic domain service', [[0, 'DynDNS'], [1, 'NO-IP']]], dyndns_username: ['Dynamic domain username'], dyndns_password: ['Dynamic domain password'], dyndns_domain: ['Dynamic domain'],
  resume_data_storage_type: ['Resume data is kept in (needs a restart)', [['Legacy', 'Files'], ['SQLite', 'A database (experimental)']]], torrent_content_remove_option: ['Deleting files', [['Delete', 'Deletes them'], ['MoveToTrash', 'Moves them to the trash']]],
  memory_working_set_limit: ['Memory limit, MiB'], current_network_interface: ['Network interface'], current_interface_name: ['Network interface name'], current_interface_address: ['Address to use on it'],
  save_resume_data_interval: ['Save resume data every, minutes'], save_statistics_interval: ['Save statistics every, minutes'], torrent_file_size_limit: ['Biggest .torrent file, bytes'], confirm_torrent_recheck: ['Ask before a recheck, in the normal page'], recheck_completed_torrents: ['Recheck when a download finishes'],
  app_instance_name: ['Name of this qBittorrent'], refresh_interval: ['Refresh of the normal page, ms'], resolve_peer_countries: ["Look up peers' countries"], reannounce_when_address_changed: ['Reannounce when the address or port changes'],
  enable_embedded_tracker: ['Built-in tracker'], embedded_tracker_port: ['Port of the built-in tracker'], embedded_tracker_port_forwarding: ['Forward that port'], mark_of_the_web: ['Mark downloads as from the internet'], ignore_ssl_errors: ['Ignore SSL errors'], python_executable_path: ['Path of Python'],
  bdecode_depth_limit: ['Bdecode depth limit'], bdecode_token_limit: ['Bdecode token limit'], async_io_threads: ['Disk threads'], hashing_threads: ['Hashing threads'], file_pool_size: ['Open files'], checking_memory_use: ['Memory for checking, MiB'],
  disk_cache: ['Disk cache, MiB'], disk_cache_ttl: ['Disk cache lasts, seconds'], disk_queue_size: ['Disk queue, bytes'], disk_io_type: ['Disk access (needs a restart)', [[0, 'Default'], [1, 'Memory mapped files'], [2, 'POSIX'], [3, 'Simple read and write']]],
  disk_io_read_mode: ['Disk read mode', [[1, 'OS cache on'], [0, 'OS cache off']]], disk_io_write_mode: ['Disk write mode', [[1, 'OS cache on'], [0, 'OS cache off'], [2, 'Write-through']]],
  enable_coalesce_read_write: ['Join reads and writes'], enable_piece_extent_affinity: ['Piece extent affinity'], enable_upload_suggestions: ['Suggest pieces to peers'], send_buffer_watermark: ['Send buffer, KiB'], send_buffer_low_watermark: ['Send buffer low mark, KiB'], send_buffer_watermark_factor: ['Send buffer factor, %'],
  connection_speed: ['New connections per second'], socket_send_buffer_size: ['Socket send buffer, KiB'], socket_receive_buffer_size: ['Socket receive buffer, KiB'], socket_backlog_size: ['Socket backlog'], outgoing_ports_min: ['Outgoing ports from'], outgoing_ports_max: ['Outgoing ports to'],
  upnp_lease_duration: ['UPnP lease, seconds'], peer_tos: ['Type of service'], utp_tcp_mixed_mode: ['When µTP and TCP mix', [[0, 'Prefer TCP'], [1, 'Share by number of peers']]], idn_support_enabled: ['International domain names'], enable_multi_connections_from_same_ip: ['Several connections from one address'],
  validate_https_tracker_certificate: ["Check trackers' certificates"], ssrf_mitigation: ['SSRF protection'], block_peers_on_privileged_ports: ['Block peers on low ports'], upload_slots_behavior: ['Upload slots', [[0, 'Fixed number'], [1, 'By upload speed']]],
  upload_choking_algorithm: ['Who gets the upload slots', [[0, 'Everyone in turn'], [1, 'The fastest'], [2, 'Anti-leech']]], announce_to_all_trackers: ['Announce to all trackers in a tier'], announce_to_all_tiers: ['Announce to all tiers'],
  announce_ip: ['Address told to trackers (needs a restart)'], announce_port: ['Port told to trackers (needs a restart)'], max_concurrent_http_announces: ['Announces at once'], stop_tracker_timeout: ['Wait for trackers when quitting, seconds'],
  peer_turnover: ['Peer turnover, %'], peer_turnover_cutoff: ['Peer turnover starts at, %'], peer_turnover_interval: ['Peer turnover every, seconds'], request_queue_size: ['Requests to one peer'], dht_bootstrap_nodes: ['DHT start nodes'],
};

const PASSWORD = new Set(['proxy_password', 'mail_notification_password', 'dyndns_password']);
const LINES = new Set(['banned_IPs', 'excluded_file_names', 'add_trackers', 'bypass_auth_subnet_whitelist', 'web_ui_custom_http_headers']);
// qBittorrent only reports these; or, for the watched folders, they're more than one value.
const FIXED = new Set(['scan_dirs', 'add_trackers_url_list', 'current_interface_name', 'random_port']);
const DECIMAL = new Set(['max_ratio']);

const typeOf = (key, v) => FIXED.has(key) || (v !== null && typeof v === 'object') ? 'fixed' : PASSWORD.has(key) ? 'password' : LINES.has(key) ? 'lines'
  : typeof v === 'boolean' ? 'bool' : typeof v === 'number' ? (DECIMAL.has(key) || !Number.isInteger(v) ? 'decimal' : 'number') : 'text';

export function advancedFields(prefs) {
  return Object.keys(prefs).filter((k) => !SHOWN.has(k) && !k.startsWith('rss_')).map((key) => {
    const [label, options] = ADVANCED[key] || [key], v = prefs[key];
    if (!options) return { key, label, type: typeOf(key, v) };
    return { key, label, type: 'select', options: options.some(([o]) => o === v) ? options : [...options, [v, String(v)]] };
  });
}
export const labelOf = (key) => ADVANCED[key]?.[0] || key;
