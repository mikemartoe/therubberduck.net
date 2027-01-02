// Deploy from therubberduk@gmail.com as a web app.
// Execute as: Me. Access: Anyone. The shared secret prevents unauthorized sending.
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var expected = PropertiesService.getScriptProperties().getProperty('RELAY_SECRET');
    var sender = Session.getEffectiveUser().getEmail().toLowerCase();
    if (!expected || !data.secret || String(data.secret) !== expected) return reply({ ok: false, error: 'Unauthorized' });
    if (sender !== 'therubberduk@gmail.com') return reply({ ok: false, error: 'Wrong sending account' });
    if (!data.to || !data.subject || !data.text) return reply({ ok: false, error: 'Missing message' });
    GmailApp.sendEmail(String(data.to), String(data.subject), String(data.text), {
      name: 'The Rubber Duck',
      replyTo: 'therubberduk@gmail.com'
    });
    return reply({ ok: true, from: sender });
  } catch (err) {
    return reply({ ok: false, error: 'Could not send message' });
  }
}
function reply(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
