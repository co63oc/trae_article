
(function(global) {
  var marked = {};
  var has = Object.prototype.hasOwnProperty;

  marked.defaults = {
    gfm: true,
    tables: true,
    breaks: false,
    pedantic: false,
    sanitize: false,
    smartLists: false,
    smartypants: false
  };

  function escape(html, encode) {
    return html
      .replace(!encode ? /&(?!#?\w+;)/g : /&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  var block = {
    newline: /^\n+/,
    code: /^( {4}[^\n]+\n*)+/,
    fences: /^ {0,3}(`{3,}|~{3,})[^\n]*\n([\s\S]*?)\s*\1\s*/,
    hr: /^ {0,3}((?:- *){3,}|(?:_ *){3,}|(?:\* *){3,})(?:\n+|$)/,
    heading: /^ *(#{1,6}) *([^\n]+?) *#* *(?:\n+|$)/,
    blockquote: /^( {0,3}> ?[^\n]+\n)+/,
    list: /^( {0,3})([-*+]|\d+\.)[^\S\n]+[\s\S]+?(?:\n+(?=\s*(?:[-*+]|\d+\.)[^\S\n])|\n+(?=\s*#{1,6})|\n{2,}(?! )(?!\s*[-*+]\s)(?!\s+\S)|\s*$)/,
    html: /^ {0,3}(<(?:!--[\s\S]*?--|(?:!|\/)?[a-zA-Z][a-zA-Z0-9-]*\b(?:[^<>]*?|[\s\S]*?)*\/?>))\s*/,
    def: /^ {0,3}\[([^\]]+)\]: *<?([^\s>]+)>?(?: +["(]([^\n]+)[")])? *(?:\n+|$)/,
    paragraph: /^((?:[^\n]+\n?(?!hr|heading|lheading|blockquote|tag|def))+)\n*/,
    text: /^[^\n]+/
  };

  function Lexer(options) {
    this.tokens = [];
    this.tokens.links = {};
    this.options = options || marked.defaults;
  }

  Lexer.lex = function(src, options) {
    var lexer = new Lexer(options);
    return lexer.lex(src);
  };

  Lexer.prototype.lex = function(src) {
    src = src
      .replace(/\r\n|\r/g, '\n')
      .replace(/\t/g, '    ')
      .replace(/\u00a0/g, ' ')
      .replace(/\u2424/g, '\n');
    return this.token(src, true);
  };

  Lexer.prototype.token = function(src, top) {
    var cap, rules = block;
    src = src.replace(/^ +$/gm, '');
    while (src) {
      if (cap = rules.newline.exec(src)) {
        src = src.substring(cap[0].length);
        if (cap[0].length > 1) this.tokens.push({ type: 'space' });
        continue;
      }
      if (cap = rules.fences.exec(src)) {
        src = src.substring(cap[0].length);
        this.tokens.push({
          type: 'code',
          text: cap[2],
          lang: cap[1]
        });
        continue;
      }
      if (cap = rules.heading.exec(src)) {
        src = src.substring(cap[0].length);
        this.tokens.push({
          type: 'heading',
          depth: cap[1].length,
          text: cap[2]
        });
        continue;
      }
      if (cap = rules.hr.exec(src)) {
        src = src.substring(cap[0].length);
        this.tokens.push({ type: 'hr' });
        continue;
      }
      if (cap = rules.blockquote.exec(src)) {
        src = src.substring(cap[0].length);
        this.tokens.push({ type: 'blockquote_start' });
        cap = cap[0].replace(/^ *> ?/gm, '');
        this.token(cap, top);
        this.tokens.push({ type: 'blockquote_end' });
        continue;
      }
      if (cap = rules.list.exec(src)) {
        src = src.substring(cap[0].length);
        var bull = cap[2];
        this.tokens.push({ type: 'list_start', ordered: bull.length > 1 });
        var listItems = cap[0].match(/^ {0,3}(?:[-*+]|\d+\.)[^\S\n]+[\s\S]*?(?:\n{2,}(?![ \t])|\s*$)/gm) || [cap[0]];
        for (var i = 0; i < listItems.length; i++) {
          this.tokens.push({ type: 'list_item_start' });
          var item = listItems[i].replace(/^ {0,3}(?:[-*+]|\d+\.)[^\S\n]/, '');
          this.token(item.replace(/^ {1,4}/gm, ''));
          this.tokens.push({ type: 'list_item_end' });
        }
        this.tokens.push({ type: 'list_end' });
        continue;
      }
      if (cap = rules.code.exec(src)) {
        src = src.substring(cap[0].length);
        this.tokens.push({
          type: 'code',
          text: cap[0].replace(/^ {4}/gm, '')
        });
        continue;
      }
      if (cap = rules.html.exec(src)) {
        src = src.substring(cap[0].length);
        this.tokens.push({
          type: 'html',
          pre: !this.options.sanitize && cap[1].match(/pre|script|style|textarea/i),
          text: cap[0]
        });
        continue;
      }
      if (top && (cap = rules.def.exec(src))) {
        src = src.substring(cap[0].length);
        this.tokens.links[cap[1].toLowerCase()] = {
          href: cap[2],
          title: cap[3]
        };
        continue;
      }
      if (top && (cap = rules.paragraph.exec(src))) {
        src = src.substring(cap[0].length);
        this.tokens.push({
          type: 'paragraph',
          text: cap[1].replace(/\n/g, ' ')
        });
        continue;
      }
      if (cap = rules.text.exec(src)) {
        src = src.substring(cap[0].length);
        this.tokens.push({
          type: 'text',
          text: cap[0]
        });
        continue;
      }
      if (src) throw new Error('Infinite loop on byte: ' + src.charCodeAt(0));
    }
    return this.tokens;
  };

  var inline = {
    escape: /^\\([\\`*{}\[\]()#+\-.!_>])/,
    autolink: /^<([^ >]+(@|:\/)[^ >]+)>/,
    url: /^((?:https?:\/\/|www\d{0,3}[.]|[a-z0-9.\-]+[.][a-z]{2,4}\/)(?:[^\s()<>]+|\(([^\s()<>]+|(\([^\s()<>]+\)))*\))+(?:\(([^\s()<>]+|(\([^\s()<>]+\)))*\)|[^\s`!()\[\]{};:'".,<>?]))/,
    tag: /^<!--[\s\S]*?-->|^<\/?[a-zA-Z][a-zA-Z0-9-]*(?:"[^"]*"|'[^']*'|[^'">])*>/,
    link: /^!?\[((?:\[[^\]]*\]|[^\[\]]|\](?=[^\[]*\]))*)\]\(\s*<?([\s\S]*?)>?(?:\s+['"]([\s\S]*?)['"])?\s*\)/,
    reflink: /^!?\[((?:\[[^\]]*\]|[^\[\]]|\](?=[^\[]*\]))*)\]\s*\[([^\]]*)\]/,
    nolink: /^!?\[((?:\[[^\]]*\]|[^\[\]]|\](?=[^\[]*\]))*)\]/,
    strong: /^\*\*([\s\S]+?)\*\*(?!\*)|^\b__([\s\S]+?)__\b/,
    em: /^\*([\s\S]+?)\*|^\b_([\s\S]+?)_\b/,
    code: /^(`+)\s*([\s\S]*?[^`])\s*\1(?!`)/,
    br: /^ {2,}\n(?!\s*$)/,
    del: /^~~(?=\S)([\s\S]*?\S)~~/,
    text: /^[\s\S]+?(?=[\\<!\[_*`~]|https?:\/\/|www\d{0,3}[.]|[a-z0-9.\-]+[.][a-z]{2,4}\/| {2,}\n|$)/
  };

  function InlineLexer(links, options) {
    this.links = links;
    this.options = options || marked.defaults;
    this.rules = inline;
  }

  InlineLexer.output = function(src, links, options) {
    var inline = new InlineLexer(links, options);
    return inline.output(src);
  };

  InlineLexer.prototype.output = function(src) {
    var out = '', link, cap;
    while (src) {
      if (cap = this.rules.escape.exec(src)) {
        src = src.substring(cap[0].length);
        out += escape(cap[1]);
        continue;
      }
      if (cap = this.rules.tag.exec(src)) {
        src = src.substring(cap[0].length);
        out += this.options.sanitize ? escape(cap[0]) : cap[0];
        continue;
      }
      if (cap = this.rules.link.exec(src)) {
        src = src.substring(cap[0].length);
        out += this.outputLink(cap, { href: cap[2], title: cap[3] });
        continue;
      }
      if (cap = this.rules.reflink.exec(src)) {
        src = src.substring(cap[0].length);
        link = (cap[2] || cap[1]).replace(/\s+/g, ' ');
        link = this.links[link.toLowerCase()];
        if (!link || !link.href) {
          out += cap[0].charAt(0);
          src = cap[0].substring(1) + src;
          continue;
        }
        out += this.outputLink(cap, link);
        continue;
      }
      if (cap = this.rules.strong.exec(src)) {
        src = src.substring(cap[0].length);
        out += '<strong>' + this.output(cap[2] || cap[1]) + '</strong>';
        continue;
      }
      if (cap = this.rules.em.exec(src)) {
        src = src.substring(cap[0].length);
        out += '<em>' + this.output(cap[2] || cap[1]) + '</em>';
        continue;
      }
      if (cap = this.rules.code.exec(src)) {
        src = src.substring(cap[0].length);
        out += '<code>' + escape(cap[2], true) + '</code>';
        continue;
      }
      if (cap = this.rules.del.exec(src)) {
        src = src.substring(cap[0].length);
        out += '<del>' + this.output(cap[1]) + '</del>';
        continue;
      }
      if (cap = this.rules.br.exec(src)) {
        src = src.substring(cap[0].length);
        out += '<br>';
        continue;
      }
      if (cap = this.rules.url.exec(src)) {
        src = src.substring(cap[0].length);
        out += '<a href="' + cap[0] + '">' + cap[0] + '</a>';
        continue;
      }
      if (cap = this.rules.autolink.exec(src)) {
        src = src.substring(cap[0].length);
        if (cap[2] === '@') out += '<a href="mailto:' + cap[1] + '">' + cap[1] + '</a>';
        else out += '<a href="' + cap[1] + '">' + cap[1] + '</a>';
        continue;
      }
      if (cap = this.rules.text.exec(src)) {
        src = src.substring(cap[0].length);
        out += escape(cap[0]);
        continue;
      }
      if (src) throw new Error('Infinite loop on byte: ' + src.charCodeAt(0));
    }
    return out;
  };

  InlineLexer.prototype.outputLink = function(cap, link) {
    var href = escape(link.href), title = link.title ? escape(link.title) : null;
    return cap[0].charAt(0) !== '!'
      ? '<a href="' + href + '"' + (title ? ' title="' + title + '"' : '') + '>' + this.output(cap[1]) + '</a>'
      : '<img src="' + href + '" alt="' + escape(cap[1]) + '"' + (title ? ' title="' + title + '"' : '') + '>';
  };

  function Parser(options) {
    this.tokens = [];
    this.token = null;
    this.options = options || marked.defaults;
  }

  Parser.parse = function(src, options) {
    var parser = new Parser(options);
    return parser.parse(src);
  };

  Parser.prototype.parse = function(src) {
    this.inline = new InlineLexer(src.links, this.options);
    this.tokens = src.reverse();
    var out = '';
    while (this.next()) out += this.tok();
    return out;
  };

  Parser.prototype.next = function() {
    return this.token = this.tokens.pop();
  };

  Parser.prototype.peek = function() {
    return this.tokens[this.tokens.length - 1] || 0;
  };

  Parser.prototype.tok = function() {
    var body;
    switch (this.token.type) {
      case 'space': return '';
      case 'hr': return '<hr>\n';
      case 'heading': return '<h' + this.token.depth + '>' + this.inline.output(this.token.text) + '</h' + this.token.depth + '>\n';
      case 'code':
        return '<pre><code' + (this.token.lang ? ' class="' + this.token.lang + '"' : '') + '>'
          + escape(this.token.text, true) + '</code></pre>\n';
      case 'blockquote_start':
        body = '';
        while (this.next().type !== 'blockquote_end') body += this.tok();
        return '<blockquote>\n' + body + '</blockquote>\n';
      case 'list_start':
        var type = this.token.ordered ? 'ol' : 'ul';
        body = '';
        while (this.next().type !== 'list_end') body += this.tok();
        return '<' + type + '>\n' + body + '</' + type + '>\n';
      case 'list_item_start':
        body = '';
        while (this.next().type !== 'list_item_end') body += this.token.type === 'text' ? this.parseText() : this.tok();
        return '<li>' + body + '</li>\n';
      case 'html': return this.token.text;
      case 'paragraph': return '<p>' + this.inline.output(this.token.text) + '</p>\n';
      case 'text': return this.parseText();
    }
  };

  Parser.prototype.parseText = function() {
    var body = this.token.text;
    while (this.peek().type === 'text') body += '\n' + this.next().text;
    return this.inline.output(body);
  };

  marked.lexer = Lexer.lex;
  marked.parser = Parser.parse;

  marked = function(src, opt) {
    try {
      if (typeof src !== 'string') throw new Error('marked: Expected string but got ' + typeof src);
      opt = opt || marked.defaults;
      var tokens = Lexer.lex(src, opt);
      return Parser.parse(tokens, opt);
    } catch (e) {
      throw e;
    }
  };

  marked.setOptions = function(opt) {
    for (var k in opt) if (has.call(opt, k)) marked.defaults[k] = opt[k];
    return marked;
  };

  global.marked = marked;
})(typeof window !== 'undefined' ? window : this);
