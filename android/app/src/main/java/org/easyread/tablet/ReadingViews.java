package org.easyread.tablet;

import android.view.*;
import android.webkit.*;
import android.widget.*;
import org.json.*;
import java.io.*;

// 正文与原页分别持有自己的视图，切换排版时保留图表、表单和滚动状态。
final class ReadingViews {
    final MainActivity a;
    final File path;
    final String paperData;
    final String id;
    final boolean pdf;
    final LinearLayout host;
    WebView flow,original;
    WebView pendingTarget;
    JSONObject pendingPosition,returnToFlow;
    boolean compare,usingFlow,closed;
    final java.util.Set<WebView> ready=new java.util.HashSet<>();
    ReadingViews(MainActivity a, File path, JSONObject paper, String paperData){
        this.a=a;this.path=path;this.id=a.active;this.paperData=paperData;
        pdf=!"web".equals(paper.optJSONObject("meta").optString("source_type"));
        usingFlow=pdf||a.shelf.prefs.getBoolean("flow."+id,false);
        compare=pdf&&a.shelf.prefs.getBoolean("compare."+id,false);if(compare)usingFlow=false;
        host=new LinearLayout(a);a.article.addView(host,new LinearLayout.LayoutParams(-1,0,1));
        host.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{if(!closed&&(r-l!=or-ol||b-t!=ob-ot))host.post(()->{if(!closed){layout();a.updateBar();}});});
    }
    void start()throws Exception{
        if(usingFlow||pdf)flow=create(true);
        if(!usingFlow||compare)original=create(false);
        a.web=usingFlow?flow:original;layout();a.updateBar();
    }
    WebView create(boolean reflow)throws Exception{
        WebView view=new WebView(a);WebSettings s=view.getSettings();
        s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowContentAccess(false);
        s.setAllowFileAccess(false);s.setBlockNetworkLoads(true);s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);s.setMediaPlaybackRequiresUserGesture(true);
        s.setUseWideViewPort(true);s.setLoadWithOverviewMode(!reflow&&!pdf);
        if(!reflow&&pdf){s.setMinimumFontSize(1);s.setMinimumLogicalFontSize(1);}
        s.setTextZoom(!pdf&&!reflow?a.shelf.prefs.getInt("textZoom",100):100);
        CookieManager.getInstance().setAcceptThirdPartyCookies(view,false);
        view.setOnTouchListener((v,event)->{if(event.getAction()==MotionEvent.ACTION_DOWN)a.web=view;return false;});
        host.addView(view,new LinearLayout.LayoutParams(0,-1,1));
        ArticleClient client=new ArticleClient(path,a.getAssets(),reflow,()->{
            if(closed)return;
            try{
                JSONObject cfg=new JSONObject().put("mode",a.lang)
                    .put("marks",a.notes.visible(id)).put("appearance",appearance())
                    .put("position",pendingTarget==view?pendingPosition:a.localPos(id));
                view.evaluateJavascript(a.entryScript+"(Object.assign("+paperData+","+cfg+"))",v->{if(closed)return;ready.add(view);
                    if(pendingTarget==view)restorePending();call(view,"language("+JSONObject.quote(a.lang)+")",null);
                    applyAppearance();if(view.getVisibility()==View.VISIBLE)a.status.setVisibility(View.GONE);});
            }catch(Exception e){a.failure(e);}
        });
        view.setWebViewClient(client);view.loadUrl(client.start);return view;
    }
    boolean split(){return pdf&&compare&&host.getWidth()>=a.dp(800)&&a.getResources().getConfiguration().orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE;}
    void layout(){
        boolean both=split();
        if(flow!=null)flow.setVisibility(both||usingFlow?View.VISIBLE:View.GONE);
        if(original!=null)original.setVisibility(both||!usingFlow?View.VISIBLE:View.GONE);
        if(!both)a.web=usingFlow?flow:original;
    }
    void switchTo(boolean wantFlow){
        if(closed)return;
        WebView before=a.web;
        call(before,"locationNow()",raw->{if(closed)return;
            try{
                JSONObject pos=raw!=null&&raw.startsWith("{")?new JSONObject(raw):a.localPos(id);
                if(pdf&&!wantFlow&&before==flow)returnToFlow=pos;
                if(pdf&&wantFlow&&returnToFlow!=null&&(!split()||!a.shelf.prefs.getBoolean("pdfFollow",true)))pos=returnToFlow;
                if(wantFlow&&flow==null)flow=create(true);
                if(!wantFlow&&original==null)original=create(false);
                usingFlow=wantFlow;compare=pdf&&!wantFlow;
                a.shelf.prefs.edit().putBoolean("flow."+id,usingFlow).putBoolean("compare."+id,compare).apply();
                pendingTarget=wantFlow?flow:original;pendingPosition=pos;layout();a.web=pendingTarget;restorePending();a.updateBar();
            }catch(Exception e){a.failure(e);}
        });
    }
    void restorePending(){if(pendingTarget==null||!ready.contains(pendingTarget))return;
        if(pendingPosition!=null)call(pendingTarget,"restore("+pendingPosition+")",null);
        pendingPosition=null;pendingTarget=null;
    }
    void follow(WebView from,JSONObject p){
        if(split()&&a.shelf.prefs.getBoolean("pdfFollow",true)){
            WebView target=from==flow?original:flow;
            call(target,"follow("+p+")",null);
        }
    }
    static void call(WebView v,String code,ValueCallback<String> cb){
        if(v!=null)v.evaluateJavascript("window.easyreadTablet?."+code,cb);else if(cb!=null)cb.onReceiveValue("null");
    }
    void both(String cmd){call(flow,cmd,null);call(original,cmd,null);}
    JSONObject appearance()throws JSONException{
        return new JSONObject(a.shelf.prefs.getString("appearance","{}")).put("zoom",a.shelf.prefs.getInt("pageZoom",100))
            .put("follow",a.shelf.prefs.getBoolean("pdfFollow",true));
    }
    void applyAppearance(){try{both("appearance("+appearance()+")");}catch(JSONException e){a.failure(e);}}
    void close(){closed=true;for(WebView view:new WebView[]{flow,original})if(view!=null){host.removeView(view);view.destroy();}a.web=null;a.disk.execute(()->a.shelf.release(path));}
}
