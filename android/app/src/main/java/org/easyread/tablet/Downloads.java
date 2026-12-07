package org.easyread.tablet;

import android.app.AlertDialog;
import android.content.SharedPreferences;
import org.json.*;
import java.io.*;
import java.util.*;

final class Downloads {
    final MainActivity a;
    final Set<String> busy=new HashSet<>();
    Downloads(MainActivity a){this.a=a;}
    static String state(Shelf s,String id){
        if(s.prefs.contains("error."+id))return "下载失败 · 重试";
        if(s.directory(id)==null)return "未下载";
        String latest=s.prefs.getString("available."+id,"");
        if(latest.equals("-"))return "仅在本机";
        if(latest.isEmpty())return "已下载 · 待检查";
        return latest.equals(s.prefs.getString("revision."+id,""))?"已是最新":"可更新";
    }
    JSONArray check(Connection c)throws Exception{
        JSONArray rows=c.json("/library",null).getJSONArray("books");SharedPreferences.Editor ed=a.shelf.prefs.edit();
        for(String id:a.shelf.ids())ed.putString("available."+id,"-");
        for(int i=0;i<rows.length();i++){JSONObject b=rows.getJSONObject(i);ed.putString("available."+b.getString("id"),b.optString("revision"));}
        ed.putLong("catalogChecked",System.currentTimeMillis()).apply();return rows;
    }
    void daily(){Connection c=a.link;if(c==null||System.currentTimeMillis()-a.shelf.prefs.getLong("catalogChecked",0)<86400000)return;
        a.io.execute(()->{try{check(c);a.runOnUiThread(()->{if(a.active==null)a.reloadLibrary();});}catch(Exception ignored){}});
    }
    void show(){
        if(a.link==null){a.pairChoices();return;}Connection c=a.link;
        a.io.execute(()->{try{JSONArray books=check(c);a.runOnUiThread(()->{
            if(a.active!=null)return;a.reloadLibrary();if(books.length()==0){a.message("请在 Windows 配对窗口勾选要共享的文献");return;}
            String[] rows=new String[books.length()];
            for(int i=0;i<rows.length;i++){JSONObject b=books.optJSONObject(i);String id=b.optString("id");
                rows[i]=b.optString("title")+"　"+(busy.contains(id)?"下载中":state(a.shelf,id));}
            new AlertDialog.Builder(a).setTitle("从 Windows 下载或更新").setItems(rows,(d,n)->download(c,books.optJSONObject(n))).setNegativeButton("关闭",null).show();
        });}catch(Exception e){a.runOnUiThread(()->error("无法获取共享文献",e,this::show));}});
    }
    void download(Connection c,JSONObject book){
        String id=book.optString("id"),title=book.optString("title");if(!busy.add(id))return;
        a.message("正在下载 "+title);a.reloadLibrary();
        a.io.execute(()->{try{
            a.shelf.download(c,id,title);a.shelf.prefs.edit().remove("error."+id).apply();
            a.runOnUiThread(()->{busy.remove(id);a.reloadLibrary();a.message("已下载，可离线阅读");});
        }catch(Exception e){
            a.shelf.prefs.edit().putString("error."+id,reason(e)).apply();
            a.runOnUiThread(()->{busy.remove(id);a.reloadLibrary();error(title,e,()->download(c,book));});
        }});
    }
    String reason(Exception e){
        if(e instanceof java.net.SocketTimeoutException)return "连接超时，请确认电脑和平板在同一网络，且 Windows 已开启共享。";
        if(e instanceof java.net.ConnectException||e instanceof java.net.NoRouteToHostException)return "无法连接电脑，请检查局域网和 Windows 共享窗口。";
        return e.getMessage()==null?"传输未完成":e.getMessage();
    }
    void error(String title,Exception e,Runnable retry){new AlertDialog.Builder(a).setTitle(title).setMessage(reason(e)).setNegativeButton("关闭",null).setPositiveButton("重试",(d,n)->retry.run()).show();}
}
