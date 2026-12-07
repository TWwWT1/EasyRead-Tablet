package org.easyread.tablet;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.*;
import org.json.*;
import java.io.*;
import java.net.URLConnection;
import java.util.*;

final class ArticleClient extends WebViewClient {
    static final String HOME="https://reader.easyread.invalid";
    final File dir;final AssetManager assets;
    final JSONObject files;
    final String start;
    final Runnable onReady;
    private boolean readingToolsStarted;
    ArticleClient(File dir,AssetManager assets, boolean flow, Runnable onReady)throws Exception{
        this.dir=dir;this.assets=assets;this.onReady=onReady;
        File idx=new File(dir,"archive/index.json");
        JSONObject manifest=idx.isFile()?Shelf.object(idx):new JSONObject();
        files=manifest.optJSONObject("files");
        String source=manifest.optString("source");
        start=flow?HOME+"/tablet/flow.html":files!=null && source.startsWith("https://") && files.has(source)?source:
              new File(dir,"source.html").isFile()?HOME+"/book/source.html":HOME+"/tablet/read.html";
    }
    public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest req){
        if(req.isForMainFrame())return !withoutHash(req.getUrl().toString()).equals(withoutHash(start));
        return false;
    }
    static String withoutHash(String s){int n=s.indexOf('#');return n<0?s:s.substring(0,n);}
    static WebResourceResponse empty(int status){return new WebResourceResponse("text/plain","UTF-8",status,"Unavailable",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
    static String mime(String p){
        if(p.endsWith(".mjs")||p.endsWith(".js"))return "text/javascript";
        if(p.endsWith(".wasm"))return "application/wasm";
        if(p.endsWith(".webp"))return "image/webp";
        if(p.endsWith(".svg"))return "image/svg+xml";
        if(p.endsWith(".woff2"))return "font/woff2";
        if(p.endsWith(".woff"))return "font/woff";
        if(p.endsWith(".json"))return "application/json";
        String type=URLConnection.guessContentTypeFromName(p);
        return type==null?"application/octet-stream":type;
    }
    static WebResourceResponse stream(File f,String type,Map<String,String> hdr,String range)throws Exception{
        long size=f.length(),first=0,last=size-1;boolean partial=false;
        if(range!=null && range.matches("bytes=[0-9]+-[0-9]*")){
            String[] parts=range.substring(6).split("-",-1);first=Long.parseLong(parts[0]);
            if(!parts[1].isEmpty())last=Math.min(last,Long.parseLong(parts[1]));
            if(first>last)return empty(416);partial=true;
        }
        FileInputStream in=new FileInputStream(f);in.getChannel().position(first);
        long length=last-first+1;
        hdr.put("Accept-Ranges","bytes");hdr.put("Content-Length",String.valueOf(length));
        if(partial)hdr.put("Content-Range","bytes "+first+"-"+last+"/"+size);
        InputStream bounded=new FilterInputStream(in){
            long remaining=length;
            public int read()throws IOException{if(remaining<=0)return -1;int n=super.read();if(n>=0)remaining--;return n;}
            public int read(byte[] b,int o,int l)throws IOException{if(remaining<=0)return -1;int n=super.read(b,o,(int)Math.min(l,remaining));if(n>0)remaining-=n;return n;}
        };
        return new WebResourceResponse(type.split(";")[0],type.startsWith("text/")?"UTF-8":null,partial?206:200,partial?"Partial Content":"OK",hdr,bounded);
    }
    public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req){
        try{
            Uri uri=req.getUrl();String p=uri.getPath(),url=withoutHash(uri.toString());
            if(!"GET".equals(req.getMethod()) && !"HEAD".equals(req.getMethod()))return empty(405);
            if(start.startsWith(HOME+"/") && "https".equals(uri.getScheme()) && "reader.easyread.invalid".equals(uri.getHost())){
                if(p.startsWith("/book/")){
                    String rel=p.substring(6);
                    if(!rel.matches("paper\\.json|layout\\.json|source\\.(pdf|html)|(pages|figures)/[\\w.-]+"))return empty(404);
                    return stream(Shelf.child(dir,rel),mime(p),new HashMap<>(),req.getRequestHeaders().get("Range"));
                }
                if((p.startsWith("/tablet/")||p.startsWith("/web/"))&&!p.contains(".."))
                    return new WebResourceResponse(mime(p),p.endsWith(".wasm")?null:"UTF-8",assets.open(p.substring(1)));
            }
            if(files==null)return empty(404);
            JSONObject item=files.optJSONObject(url);
            for(int n=0;item!=null && item.has("redirect") && n<6;n++)item=files.optJSONObject(item.optString("redirect"));
            if(item==null || !item.optString("blob").matches("[a-f0-9]{64}"))return empty(404);
            JSONObject h=item.optJSONObject("headers");Map<String,String> headers=new HashMap<>();
            if(h!=null)for(String k:Arrays.asList("content-security-policy","access-control-allow-origin","cross-origin-resource-policy","cross-origin-embedder-policy","x-content-type-options")){
                if(h.has(k))headers.put(k,h.getString(k));
            }
            return stream(new File(dir,"archive/"+item.getString("blob")),h==null?mime(p):h.optString("content-type",mime(p)),headers,req.getRequestHeaders().get("Range"));
        }catch(Exception e){return empty(404);}
    }
    @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon){
        readingToolsStarted=false;
    }
    private void startReadingTools(WebView view,String url){
        if(readingToolsStarted||url==null||!withoutHash(start).equals(withoutHash(url)))return;
        view.evaluateJavascript("Boolean(document.head && document.body)",result->{
            String current=view.getUrl();
            if(readingToolsStarted||!"true".equals(result)||current==null||!withoutHash(start).equals(withoutHash(current)))return;
            readingToolsStarted=true;
            onReady.run();
        });
    }
    // 首屏可见时就接入选文和译文，较慢的图片、图表继续在后台加载。
    @Override public void onPageCommitVisible(WebView view,String url){startReadingTools(view,url);}
    @Override public void onPageFinished(WebView view,String url){startReadingTools(view,url);}
}
