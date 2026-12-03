import http.server, json, base64, sys, os
import pathlib
D=str(pathlib.Path(__file__).parent / "out"); pathlib.Path(D, "shots").mkdir(parents=True, exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a, directory=str(pathlib.Path(__file__).parent / "testext"), **k)
    def log_message(s,*a): pass
    def do_POST(s):
        b=s.rfile.read(int(s.headers['Content-Length'])); j=json.loads(b)
        if 'img' in j:
            open(f"{D}/shots/{j['shot']}.png","wb").write(base64.b64decode(j['img'].split(',')[1])); j={'shot':j['shot'],'saved':True}
        with open(D+"/reports.jsonl","a") as f: f.write(json.dumps(j)+"\n")
        s.send_response(200); s.send_header('Access-Control-Allow-Origin','*'); s.end_headers()
    def do_GET(s):
        if s.path.startswith('/echo'):
            # echo headers seen (for referer checks)
            with open(D+"/reports.jsonl","a") as f: f.write(json.dumps({'echo':s.path,'referer':s.headers.get('Referer'),'origin':s.headers.get('Origin')})+"\n")
            s.send_response(200); s.end_headers(); s.wfile.write(b'ok'); return
        super().do_GET()
http.server.ThreadingHTTPServer(("127.0.0.1",8765),H).serve_forever()
