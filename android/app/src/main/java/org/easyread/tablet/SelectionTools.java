package org.easyread.tablet;

import android.app.AlertDialog;
import android.content.*;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.PopupWindow;
import org.json.JSONObject;

final class SelectionTools {
    final MainActivity app;
    ActionMode active;
    PopupWindow popup;
    ChromeView tools;
    String style;
    SelectionTools(MainActivity app){this.app=app;}
    void start(ActionMode mode){
        if(active!=null)close();
        active=mode;
        app.selected(s->{
            if(active!=mode||s==null||app.web==null||app.isFinishing())return;
            int[] loc=new int[2];app.web.getLocationOnScreen(loc);
            Rect bounds=new Rect();app.frame.getWindowVisibleDisplayFrame(bounds);
            int width=Math.min(app.dp(694),Math.min(bounds.width(),app.web.getWidth())-app.dp(12));
            if(width<app.dp(210))return;
            int rows=width>=app.dp(644)?1:width>=app.dp(362)?2:3;
            int height=app.dp(11+44*rows);
            int left=Math.max(bounds.left+app.dp(4),Math.min(loc[0]+Math.round(app.web.getWidth()*(float)s.optDouble("x",.5))-width/2,bounds.right-width-app.dp(4)));
            int top=loc[1]+Math.round(app.web.getHeight()*(float)s.optDouble("top",.5))-height-app.dp(10);
            if(top<loc[1])top=loc[1]+Math.round(app.web.getHeight()*(float)s.optDouble("bottom",.5))+app.dp(12);
            top=Math.max(bounds.top,Math.min(top,bounds.bottom-height));
            style=app.shelf.prefs.getString("markStyle","highlight");
            tools=new ChromeView(app,"selection",this::act);tools.setBackgroundColor(0xfffbfaf6);
            popup=new PopupWindow(tools,width,height,false);
            GradientDrawable bg=new GradientDrawable();bg.setColor(0xfffbfaf6);bg.setCornerRadius(app.dp(10));bg.setStroke(app.dp(1),0xffe2dcd0);
            popup.setBackgroundDrawable(bg);popup.setElevation(app.dp(6));tools.setClipToOutline(true);tools.setBackground(bg);
            popup.setInputMethodMode(PopupWindow.INPUT_METHOD_NOT_NEEDED);
            popup.showAtLocation(app.frame,Gravity.TOP|Gravity.LEFT,left,top);render();hideSystemMenu.run();
        });
    }
    // 隐藏系统的浮动菜单，同时保留 WebView 自己的两个拖选手柄。
    final Runnable hideSystemMenu=new Runnable(){public void run(){
        if(popup==null||!popup.isShowing()||active==null)return;
        active.hide(2400);app.handler.postDelayed(this,1800);
    }};
    void render(){try{tools.model(new JSONObject().put("style",style));}catch(Exception ignored){}}
    void act(String cmd,String value){
        if(active==null)return;
        if(cmd.equals("style") && ("underline".equals(value)||"highlight".equals(value))){
            style=value;app.shelf.prefs.edit().putString("markStyle",style).apply();render();return;
        }
        ActionMode mode=active;
        app.selected(s->{
            if(active!=mode||s==null)return;
            String id=app.active,quote=s.optString("quote");
            mode.finish();if(id==null)return;
            switch(cmd){
                case "mark":
                    if(java.util.Arrays.asList("yellow","green","blue","pink").contains(value))app.saveAnnotation(id,s,"","mark",style,value);
                    break;
                case "ask":app.openChat(s);break;
                case "note":case "paper":case "question":app.editAnnotation(s,cmd);break;
                case "source":case "lookup":
                    String text=s.optString(cmd.equals("source")?"original":"translation");
                    if(text.isEmpty())text=cmd.equals("source")?"此处没有可定位的原文段落。":"本机没有此处的译文。";
                    new AlertDialog.Builder(app).setTitle(cmd.equals("source")?"原文段落":"段落译文").setMessage(text).setPositiveButton("关闭",null).show();break;
                case "copy":
                    android.content.ClipboardManager manager=(android.content.ClipboardManager)app.getSystemService(Context.CLIPBOARD_SERVICE);
                    manager.setPrimaryClip(ClipData.newPlainText("EasyRead",quote));break;
            }
        });
    }
    void finish(ActionMode mode){if(active==mode)close();}
    void close(){
        app.handler.removeCallbacks(hideSystemMenu);active=null;
        if(popup!=null){popup.dismiss();popup=null;}
        if(tools!=null){tools.dispose();tools=null;}
    }
}
