package org.easyread.tablet;

import android.content.Context;
import android.net.Uri;
import android.webkit.*;
import org.json.JSONObject;

// 软件界面和文献使用独立的视图与来源。界面只能读取随安装包分发的资源。
final class ChromeView extends WebView {
    interface Actions { void run(String command, String value); }
    private static final String ORIGIN="https://ui.easyread.invalid";
    private JSONObject model=new JSONObject();
    private boolean ready;

    ChromeView(Context context, String page, Actions actions) {
        super(context);
        setBackgroundColor(0xfff6f3ec);
        getSettings().setJavaScriptEnabled(true);
        getSettings().setAllowFileAccess(false);
        getSettings().setAllowContentAccess(false);
        getSettings().setBlockNetworkLoads(true);
        setVerticalScrollBarEnabled(false);
        setWebViewClient(new WebViewClient(){
            public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest request){
                Uri uri=request.getUrl();
                String path=uri.getPath();
                if(ORIGIN.equals(uri.getScheme()+"://"+uri.getAuthority()) && path!=null &&
                    path.matches("/(ui|web)/[a-zA-Z0-9./_-]+") && !path.contains("..")){
                    try{return new WebResourceResponse(ArticleClient.mime(path),"UTF-8",context.getAssets().open(path.substring(1)));}
                    catch(Exception ignored){}
                }
                return ArticleClient.empty(404);
            }
            public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest request){
                Uri uri=request.getUrl();
                if(request.isForMainFrame() && "easyread-ui".equals(uri.getScheme()) && "action".equals(uri.getHost()) && ready){
                    String cmd=uri.getQueryParameter("cmd"),val=uri.getQueryParameter("value");
                    if(cmd!=null)actions.run(cmd,val==null?"":val);
                }
                return true;
            }
            public void onPageFinished(WebView v,String url){if(url.equals(ORIGIN+"/ui/"+page+".html")){ready=true;render();}}
        });
        loadUrl(ORIGIN+"/ui/"+page+".html");
    }
    void model(JSONObject next){model=next;render();}
    private void render(){if(ready)evaluateJavascript("window.render?.("+model+")",null);}
    void dispose(){ready=false;if(getParent() instanceof android.view.ViewGroup)((android.view.ViewGroup)getParent()).removeView(this);destroy();}
}
