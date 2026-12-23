/*jslint browser:true */
/*globals onUpdate*/

function normalizeIP(ip_address) {
  "use strict";
  return ip_address ? ip_address.split(":").join("").split(".").join("") : null;
}

function dismissAddAnotherPopup(win, ip_address) {
  "use strict";
  win.close();
  var id = normalizeIP(ip_address);
  var host = django.jQuery("#addr_" + id);
  host.replaceWith('<a class="used" id="addr_' + id + '">' + ip_address + "</a>");
}

django.jQuery(function ($) {
  "use strict";
  $("#jstree").on("ready.jstree", function (e, data) {
    // A trick to open the tree automatically
    // till the point of the current node only.
    $("#jstree").jstree(true).select_node(window.current_subnet);
    $("#jstree").jstree(true).deselect_node(window.current_subnet);
  });
  $("#jstree")
    .jstree()
    .bind("activate_node.jstree", function (e, data) {
      // Open the specific subnet page that used clicked on.
      document.location.href = data.node.a_attr.href;
    });

  // go to keyup
  $("#goto-input").on("keyup", function (event) {
    event.preventDefault();
    if (event.key === "Enter") {
      django.jQuery("#goto-button").trigger("click");
    }
  });
});

function initHostsInfiniteScroll(
  $,
  current_subnet,
  address_add_url,
  address_change_url,
) {
  "use strict";
  var renderedPages = 5,
    fetchedPages = [],
    busy = false,
    nextPageUrl = "/api/v1/ipam/subnet/" + current_subnet + "/hosts/",
    previousPageUrl = null,
    lastRenderedPage = 0; //1 based indexing (0 -> no page rendered)
  function addressListItem(addr) {
    var id = normalizeIP(addr.address);
    if (addr.used) {
      //note 1234 was passed as a dummy to be later on replaced in the script
      return (
        '<a class = "used" href=\"' +
        address_change_url.replace("1234", addr.ip_address_id) +
        "?_to_field=id&amp;_popup=1&amp;ip_address=" +
        addr.address +
        "&amp;subnet=" +
        current_subnet +
        '"onclick="return showAddAnotherPopup(this);" ' +
        'id="addr_' +
        id +
        '">' +
        addr.address +
        "</a>"
      );
    }
    if (addr.reserved) {
      return '<span class="reserved" id="addr_' + id + '">' + addr.address + "</span>";
    }
    return (
      '<a href=\"' +
      address_add_url +
      "?_to_field=id&amp;_popup=1&amp;ip_address=" +
      addr.address +
      "&amp;subnet=" +
      current_subnet +
      '"onclick="return showAddAnotherPopup(this);" ' +
      'id="addr_' +
      id +
      '">' +
      addr.address +
      "</a>"
    );
  }
  function pageContainer(page) {
    var div = $('<div class="page"></div>');
    page.forEach(function (address) {
      div.append(addressListItem(address));
    });
    return div;
  }
  function validateIp(ip_address, callback) {
    if (ip_address === "") {
      callback(true);
      return;
    }
    $.ajax({
      type: "GET",
      url: "/api/v1/ipam/subnet/" + current_subnet + "/hosts/?start=" + ip_address,
      success: function (res) {
        callback(res.results[0].address === ip_address);
      },
      error: function (error) {
        callback(false);
        throw error;
      },
    });
  }
  function highlight(address) {
    $("#subnet-visual .highlight").removeClass("highlight");
    address.addClass("highlight");
    setTimeout(function () {
      address.removeClass("highlight");
    }, 2000);
  }
  function goTo() {
    var input = $("#goto-input").val().toLowerCase().trim();
    validateIp(input, function (isValid) {
      if (!isValid) {
        $("#invalid-address").show();
        return;
      }
      $("#invalid-address").hide();
      var container = $("#subnet-visual"),
        address = $("#addr_" + normalizeIP(input));
      if (address.length) {
        container.scrollTop(
          container.scrollTop() + address.offset().top - container.offset().top,
        );
        highlight(address);
        return;
      }
      nextPageUrl = "/api/v1/ipam/subnet/" + current_subnet + "/hosts/?start=" + input;
      previousPageUrl = null;
      container.empty();
      fetchedPages = [];
      lastRenderedPage = 0;
      busy = false;
      onUpdate();
    });
  }
  function appendPage() {
    $("#subnet-visual").append(pageContainer(fetchedPages[lastRenderedPage]));
    if (lastRenderedPage >= renderedPages) {
      var removedDiv = $("#subnet-visual div:first");
      $("#subnet-visual").scrollTop(
        $("#subnet-visual").scrollTop() - removedDiv.height(),
      );
      removedDiv.remove();
    }
    lastRenderedPage += 1;
    busy = false;
    onUpdate();
  }
  function fetchNextPage() {
    var pages = fetchedPages;
    $.ajax({
      type: "GET",
      url: nextPageUrl,
      success: function (res) {
        // "go to" was used while waiting for the response
        if (pages !== fetchedPages) {
          return;
        }
        var isFirstPage = !fetchedPages.length;
        fetchedPages.push(res.results);
        nextPageUrl = res.next;
        if (isFirstPage) {
          previousPageUrl = res.previous;
        }
        appendPage();
        if (isFirstPage && previousPageUrl) {
          highlight($("#addr_" + normalizeIP(res.results[0].address)));
        }
      },
      error: function (error) {
        busy = false;
        throw error;
      },
    });
  }
  function prependPage() {
    var container = $("#subnet-visual"),
      height = container[0].scrollHeight;
    container.prepend(pageContainer(fetchedPages[0]));
    container.scrollTop(container.scrollTop() + container[0].scrollHeight - height);
    if (lastRenderedPage >= renderedPages) {
      container.children().last().remove();
    } else {
      lastRenderedPage += 1;
    }
    busy = false;
    onUpdate();
  }
  function fetchPreviousPage() {
    var pages = fetchedPages;
    $.ajax({
      type: "GET",
      url: previousPageUrl,
      success: function (res) {
        if (pages !== fetchedPages) {
          return;
        }
        var firstAddress = fetchedPages[0][0].address,
          overlap = res.results.findIndex(function (addr) {
            return addr.address === firstAddress;
          });
        // The first page of the subnet can overlap with the page we started from
        fetchedPages.unshift(
          overlap === -1 ? res.results : res.results.slice(0, overlap),
        );
        previousPageUrl = res.previous;
        prependPage();
      },
      error: function (error) {
        busy = false;
        throw error;
      },
    });
  }
  function pageDown() {
    busy = true;
    if (fetchedPages.length > lastRenderedPage) {
      appendPage();
    } else if (nextPageUrl !== null) {
      fetchNextPage();
    } else {
      busy = false;
    }
  }
  function pageUp() {
    busy = true;
    if (lastRenderedPage > renderedPages) {
      $("#subnet-visual div:last").remove();
      var addedDiv = pageContainer(fetchedPages[lastRenderedPage - renderedPages - 1]);
      $("#subnet-visual").prepend(addedDiv);
      $("#subnet-visual").scrollTop(
        $("#subnet-visual").scrollTop() + addedDiv.height(),
      );
      lastRenderedPage -= 1;
    } else if (previousPageUrl !== null) {
      fetchPreviousPage();
      return;
    }
    busy = false;
  }
  function onUpdate() {
    if (!busy) {
      var scrollTop = $("#subnet-visual").scrollTop(),
        scrollBottom = scrollTop + $("#subnet-visual").innerHeight(),
        height = $("#subnet-visual")[0].scrollHeight,
        hasNextPage = fetchedPages.length > lastRenderedPage || nextPageUrl !== null;
      if (hasNextPage && height * 0.75 <= scrollBottom) {
        pageDown();
      } else if (height * 0.25 >= scrollTop) {
        pageUp();
      }
    }
  }
  $("#goto-button").on("click", function () {
    goTo();
  });
  $("#subnet-visual").scroll(onUpdate);
  onUpdate();
}

function initSubnetAllocationGraph($, allocationUrl, labels, title) {
  "use strict";
  var rootStyle = getComputedStyle(document.documentElement),
    addresses = gettext("addresses");
  $.ajax({
    type: "GET",
    url: allocationUrl,
    success: function (allocation) {
      var values = [allocation.available, allocation.reserved, allocation.used];
      Plotly.newPlot(
        "graph",
        [
          {
            values: values,
            labels: labels,
            customdata: labels.map(function (label) {
              return label.toLowerCase();
            }),
            type: "pie",
            sort: false,
            hovertemplate:
              "%{value:,.0f} %{customdata} " +
              addresses +
              " (%{percent:.2%})<extra></extra>",
            textinfo: "percent",
            marker: {
              colors: [
                rootStyle.getPropertyValue("--ow-color-success").trim(),
                rootStyle.getPropertyValue("--ipam-color-reserved").trim(),
                rootStyle.getPropertyValue("--ow-color-danger").trim(),
              ],
            },
            textfont: {
              size: 18,
              color: rootStyle.getPropertyValue("--ow-color-white").trim(),
            },
          },
        ],
        { title: title },
      ).then(
        function () {
          $("#graph-loading").addClass("hide");
        },
        function (error) {
          console.error("Unable to render subnet allocation", error);
          $("#graph-error").removeClass("hide");
          $("#graph-loading").addClass("hide");
        },
      );
    },
    error: function (xhr, status, error) {
      console.error("Unable to load subnet allocation", status, error);
      $("#graph-error").removeClass("hide");
      $("#graph-loading").addClass("hide");
    },
  });
}
