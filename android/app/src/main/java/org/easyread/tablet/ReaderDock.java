package org.easyread.tablet;

import android.content.Context;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import org.json.*;

final class ReaderDock {
    final MainActivity a;
    ChromeView conversation;
    String tab="问 AI",draft="",filter="全部";
    ReaderDock(MainActivity a){this.a=a;}
    GradientDrawable background(int color,int radius,boolean border){
        GradientDrawable g=new GradientDrawable();g.setColor(color);g.setCornerRadius(a.dp(radius));
        if(border)g.setStroke(a.dp(1),0xffe2dcd0);return g;
    }
    Button control(LinearLayout row,String text,Runnable action,boolean selected){
        Button b=a.button(row,text,action);b.setMinHeight(a.dp(42));b.setMinimumHeight(a.dp(42));b.setMinWidth(a.dp(44));b.setMinimumWidth(a.dp(44));
        b.setTextSize(14);b.setTextColor(0xff39362e);b.setPadding(a.dp(11),0,a.dp(11),0);
        b.setBackground(background(selected?0xfffbfaf6:0x00000000,7,selected));return b;
    }
    void remember(){if(a.question!=null)draft=a.question.getText().toString();}
    void hideKeyboard(){
        ((InputMethodManager)a.getSystemService(Context.INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(a.panel.getWindowToken(),0);
        a.panel.clearFocus();
    }
    void close(){remember();hideKeyboard();a.drawer=false;a.layoutPanes();a.updateBar();}
    void open(String which){
        remember();tab=which;a.drawer=true;
        if(!which.equals("问 AI"))hideKeyboard();
        dispose();a.panel.removeAllViews();a.question=null;
        a.panel.setBackground(background(0xfffbfaf6,0,true));a.panel.setFocusableInTouchMode(true);
        LinearLayout head=new LinearLayout(a);head.setPadding(a.dp(6),a.dp(2),a.dp(6),a.dp(2));head.setGravity(Gravity.CENTER_VERTICAL);head.setBackgroundColor(0xffefebe2);
        a.panel.addView(head);
        if(a.views!=null&&a.views.pdf)control(head,"PDF",()->{close();a.views.switchTo(false);},false);
        for(String t:new String[]{"问 AI","批注"})control(head,t,()->open(t),which.equals(t));
        head.addView(new View(a),new LinearLayout.LayoutParams(0,1,1));Button x=control(head,"×",this::close,false);x.setContentDescription("收起侧栏");
        if(which.equals("批注"))notes();else chat();a.layoutPanes();a.updateBar();
    }
    void chat(){
        conversation=new ChromeView(a,"chat",(cmd,value)->{});
        a.panel.addView(conversation,new LinearLayout.LayoutParams(-1,0,1));
        if(!a.quote.isEmpty()){
            TextView ref=a.label("“"+a.quote+"”",13);ref.setTextColor(0xff5a554c);ref.setMaxLines(2);ref.setEllipsize(android.text.TextUtils.TruncateAt.END);
            ref.setBackgroundColor(0xffefebe2);a.panel.addView(ref);
        }
        LinearLayout compose=new LinearLayout(a);compose.setGravity(Gravity.CENTER_VERTICAL);compose.setPadding(a.dp(8),a.dp(5),a.dp(8),a.dp(5));a.panel.addView(compose);
        a.question=new EditText(a);a.question.setHint("询问选文或这篇文章");a.question.setTextSize(15);a.question.setMaxLines(3);a.question.setMinHeight(a.dp(44));
        a.question.setPadding(a.dp(10),a.dp(6),a.dp(10),a.dp(6));a.question.setBackground(background(0xfffbfaf6,8,true));a.question.setText(draft);a.question.setSelection(a.question.length());
        compose.addView(a.question,new LinearLayout.LayoutParams(0,-2,1));
        Button send=control(compose,"提问",a::ask,false);send.setBackground(background(0xff2d6173,8,false));send.setTextColor(-1);
        a.panel.requestFocus();a.showAnswer();
    }
    void dispose(){if(conversation!=null){conversation.dispose();conversation=null;}}
    void edit(JSONObject m){
        LinearLayout form=a.col();form.setPadding(a.dp(16),a.dp(8),a.dp(16),0);
        EditText body=new EditText(a);body.setText(m.optString("note"));body.setHint("笔记内容");form.addView(body);
        String[] colors={"yellow","green","blue","pink"};
        Spinner ink=a.controls.choice(form,"颜色",new String[]{"黄色","绿色","蓝色","粉色"},java.util.Arrays.asList(colors).indexOf(m.optString("color")));
        Spinner pen=a.controls.choice(form,"笔迹",new String[]{"高亮","下划线"},"underline".equals(m.optString("style"))?1:0);
        new android.app.AlertDialog.Builder(a).setTitle("编辑批注").setView(form).setNegativeButton("取消",null).setPositiveButton("保存",(d,n)->{try{
            JSONObject next=new JSONObject().put("body",body.getText().toString()).put("color",colors[ink.getSelectedItemPosition()]).put("style",pen.getSelectedItemPosition()==1?"underline":"marker");
            JSONObject prev=new JSONObject().put("body",m.optString("note")).put("color",m.optString("color","yellow")).put("style",m.optString("style","marker"));
            a.notes.change(a.active,m.getString("id"),next,prev);a.refreshMarks();
        }catch(Exception e){a.failure(e);}}).show();
    }
    void notes(){
        LinearLayout tools=new LinearLayout(a);a.panel.addView(tools);
        control(tools,filter+" ▾",()->{String[] options={"全部","高亮","笔记","提问","待同步"};
            new android.app.AlertDialog.Builder(a).setTitle("筛选批注").setItems(options,(d,n)->{filter=options[n];open("批注");}).show();},false);
        if(a.shelf.prefs.contains("undo."+a.active))control(tools,"撤销",()->{try{a.notes.undo(a.active);a.refreshMarks();}catch(Exception e){a.failure(e);}},false);
        ScrollView sc=new ScrollView(a);LinearLayout list=a.col();list.setPadding(a.dp(8),a.dp(6),a.dp(8),a.dp(12));sc.addView(list);a.panel.addView(sc,new LinearLayout.LayoutParams(-1,0,1));
        try{
            JSONArray marks=a.notes.visible(a.active);
            if(marks.length()==0){list.addView(a.label("还没有批注。长按正文即可划线或记笔记。",14));return;}
            for(int i=marks.length()-1;i>=0;i--){
                JSONObject m=marks.getJSONObject(i);LinearLayout item=a.col();
                String kind=m.optString("kind",m.optString("note").isEmpty()?"mark":"note");
                String category="question".equals(kind)?"提问":"paper".equals(kind)||"note".equals(kind)?"笔记":"高亮";
                if(!"全部".equals(filter)&&!category.equals(filter)&&!("待同步".equals(filter)&&m.optBoolean("pending")))continue;
                TextView type=a.label("paper".equals(kind)?"论文笔记":"question".equals(kind)?"提问":"note".equals(kind)?"笔记":("underline".equals(m.optString("style"))?"下划线":"高亮"),12);
                type.setTextColor(0xff2d6173);type.setTypeface(null,Typeface.BOLD);
                LinearLayout head=new LinearLayout(a);head.setGravity(Gravity.CENTER_VERTICAL);item.addView(head);
                head.addView(type,new LinearLayout.LayoutParams(0,-2,1));
                final int index=i;control(head,"编辑",()->edit(m),false);
                Button remove=control(head,"删除",()->new android.app.AlertDialog.Builder(a).setTitle("删除这条批注？")
                    .setMessage(m.optString("quote")).setNegativeButton("取消",null)
                    .setPositiveButton("删除",(d,n)->a.removeAnnotation(index,m)).show(),false);
                remove.setTextColor(0xffb0472f);
                String note=m.optString("note");TextView excerpt=a.label(m.optString("quote"),14);excerpt.setMaxLines(3);item.addView(excerpt);
                if(!note.isEmpty())item.addView(a.label(note,15));
                item.setOnClickListener(v->{a.js("jump({block:"+JSONObject.quote(m.optString("block"))+"})",null);if(!a.wideDock())close();});
                item.setFocusable(true);list.addView(item);View line=new View(a);line.setBackgroundColor(0xffe2dcd0);list.addView(line,new LinearLayout.LayoutParams(-1,a.dp(1)));
            }
        }catch(JSONException e){a.failure(e);}
    }
}
